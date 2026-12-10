import type { TranscriptPart, TranscriptStep } from "@/lib/chat-record";
import { acquire, interruptSession, type ChatEvent, type PromptImage } from "@/lib/agent-session";
import {
  appendText,
  appendThought,
  finalizeToolParts,
  upsertTool,
  type AssistantPart,
} from "@/lib/assistant-parts";
import type { PromptFile } from "@/lib/prompt-files";
import { readSlashCatalog, skillPrompt } from "@/lib/slash-catalog";
import { appendMessages, readMessages } from "@/lib/transcript";

const MAX_ATTACHMENTS = 5;
const MAX_IMAGE_DATA = 2_000_000;
const MAX_FILE_DATA = 5_600_000;
const IMAGE_MIME = /^image\/(jpeg|png|webp|gif)$/;
const MIME = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i;

function fileName(value: unknown) {
  const raw = typeof value === "string" ? value.replaceAll("\\", "/") : "";
  const base = raw.split("/").pop()?.trim() ?? "";
  const clean = [...base]
    .filter((ch) => ch.charCodeAt(0) >= 32 && !'<>:"|?*'.includes(ch))
    .join("")
    .slice(0, 160);
  return clean || "file";
}

function readAttachments(value: unknown): { images: PromptImage[]; files: PromptFile[] } {
  if (value == null) return { images: [], files: [] };
  if (!Array.isArray(value)) throw new Error("Файли передані у неправильному вигляді");
  if (value.length > MAX_ATTACHMENTS) throw new Error("Можна додати щонайбільше 5 файлів");
  const images: PromptImage[] = [];
  const files: PromptFile[] = [];
  for (const item of value) {
    const row = item as { mimeType?: unknown; data?: unknown; name?: unknown };
    const mimeType =
      typeof row.mimeType === "string" && MIME.test(row.mimeType)
        ? row.mimeType
        : "application/octet-stream";
    const data = typeof row.data === "string" ? row.data.replace(/\s/g, "") : "";
    const cap = IMAGE_MIME.test(mimeType) ? MAX_IMAGE_DATA : MAX_FILE_DATA;
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length === 0 || data.length > cap) {
      throw new Error("Файл не вдалося прочитати");
    }
    if (IMAGE_MIME.test(mimeType)) images.push({ mimeType, data });
    else files.push({ name: fileName(row.name), mimeType, data });
  }
  return { images, files };
}

export async function POST(request: Request) {
  let text = "";
  let threadId: string | null = null;
  let modeId: string | undefined;
  let images: PromptImage[] = [];
  let files: PromptFile[] = [];
  let config: Record<string, string> | undefined;
  let skill = "";
  let turnId = "";
  let userMessageId = "";
  try {
    const body = (await request.json()) as {
      text?: unknown;
      threadId?: unknown;
      modeId?: unknown;
      images?: unknown;
      config?: unknown;
      skill?: unknown;
      turnId?: unknown;
      userMessageId?: unknown;
    };
    skill = typeof body.skill === "string" ? body.skill.trim() : "";
    turnId =
      typeof body.turnId === "string" && /^[A-Za-z0-9_-]{8,80}$/.test(body.turnId.trim())
        ? body.turnId.trim()
        : "";
    userMessageId =
      typeof body.userMessageId === "string" &&
      /^[0-9a-f-]{36}$/i.test(body.userMessageId.trim())
        ? body.userMessageId.trim()
        : "";
    text = typeof body.text === "string" ? body.text.trim() : "";
    threadId =
      typeof body.threadId === "string" && body.threadId.trim().length > 0
        ? body.threadId.trim()
        : null;
    if (typeof body.modeId === "string" && body.modeId.trim().length > 0) {
      modeId = body.modeId.trim();
      if (!/^[A-Za-z0-9_-]{1,32}$/.test(modeId)) {
        return Response.json({ error: "Невідомий режим" }, { status: 400 });
      }
    }
    const attachments = readAttachments(body.images);
    images = attachments.images;
    files = attachments.files;
    if (body.config && typeof body.config === "object" && !Array.isArray(body.config)) {
      const next: Record<string, string> = {};
      for (const [key, value] of Object.entries(body.config as Record<string, unknown>)) {
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(key)) continue;
        if (typeof value !== "string" || value.length === 0 || value.length > 128) continue;
        next[key] = value;
      }
      config = next;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося прочитати повідомлення";
    return Response.json({ error: message }, { status: 400 });
  }

  if (!text && images.length === 0 && files.length === 0) {
    return Response.json({ error: "Порожнє повідомлення" }, { status: 400 });
  }

  const catalog = await readSlashCatalog();
  let agentText = text;
  const expansions: string[] = [];
  const used = new Set<string>();
  let remainder = text;
  for (const row of catalog) {
    if (!row.path || !row.name) continue;
    const key = row.name.toLowerCase();
    if (used.has(key)) continue;
    const escaped = row.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?:^|[\\s\\n])/${escaped}(?=$|[\\s\\n])`);
    if (!re.test(` ${text}`)) continue;
    used.add(key);
    const prefix = `/${row.name}`;
    const at = text.indexOf(prefix);
    const after = at >= 0 ? text.slice(at + prefix.length).trim() : "";
    const args = (after.split("\n")[0] ?? "").trim();
    expansions.push(skillPrompt(row.name, row.path, args));
    remainder = remainder.replace(
      new RegExp(`(^|[\\s\\n])/${escaped}(?=$|[\\s\\n])`, "g"),
      "$1",
    );
  }
  remainder = remainder.replace(/[ \t]+\n/g, "\n").replace(/[ \t]{2,}/g, " ").trim();
  if (expansions.length > 0) {
    agentText = expansions.join("\n\n");
    if (remainder) agentText = `${agentText}\n\n${remainder}`;
  } else if (skill) {
    const row = catalog.find((item) => item.path === skill);
    if (!row?.name || !row.path) {
      return Response.json({ error: "Невідома команда" }, { status: 400 });
    }
    const prefix = `/${row.name}`;
    const args = text.startsWith(prefix) ? text.slice(prefix.length).trim() : text;
    agentText = skillPrompt(row.name, row.path, args);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (event: ChatEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          closed = true;
        }
      };
      const finish = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          closed = true;
        }
      };

      const startedAt = Date.now();
      const assistant = {
        text: "",
        thought: "",
        steps: new Map<string, TranscriptStep>(),
        parts: [] as AssistantPart[],
      };
      let sessionId = "";
      const publish = (event: ChatEvent) => {
        if (event.type === "session") sessionId = event.id;
        if (event.type === "text") {
          assistant.text += event.text;
          assistant.parts = appendText(assistant.parts, event.text);
        }
        if (event.type === "thought") {
          assistant.thought = (assistant.thought + event.text).slice(-800);
          assistant.parts = appendThought(assistant.parts, event.text);
        }
        if (event.type === "tool") {
          const known = assistant.steps.get(event.id);
          const step: TranscriptStep = {
            id: event.id,
            title: event.title ?? known?.title ?? "інструмент",
            kind: event.kind ?? known?.kind ?? "other",
            status: event.status ?? known?.status ?? "in_progress",
            paths: event.paths.length > 0 ? event.paths : (known?.paths ?? []),
            urls: event.urls && event.urls.length > 0 ? event.urls : known?.urls,
          };
          assistant.steps.set(event.id, step);
          assistant.parts = upsertTool(assistant.parts, step);
        }
        send(event);
      };
      const onAbort = () => {
        void interruptSession(threadId);
      };
      request.signal.addEventListener("abort", onAbort);
      try {
        const session = await acquire(threadId);
        await session.ready();
        threadId = session.currentId();
        publish({ type: "session", id: session.currentId(), forked: session.wasForked() });
        // After edit/resend reset, ACP has no history - seed prior phone turns as context.
        let promptText = agentText;
        if (session.wasReset()) {
          const prior = (await readMessages(session.currentId()).catch(() => null)) ?? [];
          const lines: string[] = [];
          const nl = String.fromCharCode(10);
          for (const message of prior) {
            const body = (message.text || "").trim();
            if (!body) continue;
            if (message.role === "user") lines.push("User:" + nl + body);
            else if (message.role === "assistant") lines.push("Assistant:" + nl + body.slice(0, 6000));
          }
          if (lines.length > 0) {
            promptText = [
              "[Earlier conversation in this thread - continue from here. Regenerate a fresh answer to the next user message; do not assume you already answered it.]",
              lines.join(nl + nl),
              "[Next user message]",
              agentText,
            ].join(nl + nl);
          }
        }
        // Persist user before prompt so promote/kill cannot orphan the turn in prompts[] only.
        await appendMessages(session.currentId(), [
          {
            role: "user",
            ...(userMessageId ? { id: userMessageId } : {}),
            text: text || (files.length ? "файл" : images.length ? "фото" : ""),
            images: images.map((image) => `data:${image.mimeType};base64,${image.data}`),
            files: files.map((file) => file.name),
            startedAt,
          },
        ]).catch(() => undefined);
        await session.prompt(
          { text: promptText, images, files, modeId, config, ...(turnId ? { turnId } : {}) },
          publish,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : "Невідома помилка";
        if (!/cancel/i.test(message) && !request.signal.aborted) send({ type: "error", message });
      } finally {
        request.signal.removeEventListener("abort", onAbort);
        if (/^[0-9a-f-]{36}$/i.test(sessionId)) {
          await appendMessages(sessionId, [
            {
              role: "assistant",
              text: assistant.text,
              thought: assistant.thought,
              steps: [...assistant.steps.values()],
              parts: finalizeToolParts(assistant.parts, "completed") as TranscriptPart[],
              startedAt,
              endedAt: Date.now(),
              ...(turnId ? { turnId } : {}),
            },
          ]).catch(() => undefined);
        }
        finish();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
