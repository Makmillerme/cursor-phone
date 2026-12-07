import type { TranscriptStep } from "@/lib/chat-record";
import { acquire, type ChatEvent, type PromptImage } from "@/lib/grok-session";
import { readSlashCatalog, skillPrompt } from "@/lib/slash-catalog";
import { appendMessages } from "@/lib/transcript";

const MAX_IMAGES = 4;
const MAX_DATA = 2_000_000;

function readImages(value: unknown): PromptImage[] {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new Error("Фото передані у неправильному вигляді");
  if (value.length > MAX_IMAGES) throw new Error("Можна додати щонайбільше 4 фото");
  return value.map((item) => {
    const image = item as { mimeType?: unknown; data?: unknown };
    const mimeType = typeof image.mimeType === "string" ? image.mimeType : "";
    const data = typeof image.data === "string" ? image.data.replace(/\s/g, "") : "";
    if (!/^image\/(jpeg|png|webp|gif)$/.test(mimeType)) {
      throw new Error("Підтримуються лише фото jpeg, png, webp і gif");
    }
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length === 0 || data.length > MAX_DATA) {
      throw new Error("Фото не вдалося прочитати");
    }
    return { mimeType, data };
  });
}

export async function POST(request: Request) {
  let text = "";
  let threadId: string | null = null;
  let modeId: string | undefined;
  let images: PromptImage[] = [];
  let config: Record<string, string> | undefined;
  let skill = "";
  try {
    const body = (await request.json()) as {
      text?: unknown;
      threadId?: unknown;
      modeId?: unknown;
      images?: unknown;
      config?: unknown;
      skill?: unknown;
    };
    skill = typeof body.skill === "string" ? body.skill.trim() : "";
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
    images = readImages(body.images);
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

  if (!text && images.length === 0) {
    return Response.json({ error: "Порожнє повідомлення" }, { status: 400 });
  }

  let agentText = text;
  if (skill) {
    const row = (await readSlashCatalog()).find((item) => item.path === skill);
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

      const assistant = { text: "", thought: "", steps: new Map<string, TranscriptStep>() };
      let sessionId = "";
      const publish = (event: ChatEvent) => {
        if (event.type === "session") sessionId = event.id;
        if (event.type === "text") assistant.text += event.text;
        if (event.type === "thought") assistant.thought = (assistant.thought + event.text).slice(-800);
        if (event.type === "tool") {
          const known = assistant.steps.get(event.id);
          assistant.steps.set(event.id, {
            id: event.id,
            title: event.title ?? known?.title ?? "інструмент",
            kind: event.kind ?? known?.kind ?? "other",
            status: event.status ?? known?.status ?? "in_progress",
            paths: event.paths.length > 0 ? event.paths : (known?.paths ?? []),
            urls: event.urls && event.urls.length > 0 ? event.urls : known?.urls,
          });
        }
        send(event);
      };
      try {
        const session = await acquire(threadId);
        publish({ type: "session", id: session.currentId(), forked: session.wasForked() });
        await session.prompt({ text: agentText, images, modeId, config }, publish);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Невідома помилка";
        send({ type: "error", message });
      } finally {
        if (/^[0-9a-f-]{36}$/i.test(sessionId)) {
          await appendMessages(sessionId, [
            { role: "user", text: text || "фото" },
            {
              role: "assistant",
              text: assistant.text,
              thought: assistant.thought,
              steps: [...assistant.steps.values()],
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
