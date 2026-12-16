import { appendFile, mkdir, open as fsOpen, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import type { TranscriptMessage, TranscriptPart, TranscriptStep } from "@/lib/chat-record";
import { partsFromLegacy } from "@/lib/assistant-parts";
import { dbAppendMessages, dbClearMessages, dbGetMessages, dbReplaceMessages, ensureJsonlImported } from "@/lib/chat-db";
import { phoneTranscriptsDir, requireWorkspace, stateDir } from "@/lib/runtime-config";

function fileFor(id: string, dir = phoneTranscriptsDir()) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return path.join(dir, `${id}.jsonl`);
}

function noWorkspaceTranscriptsDir() {
  return path.join(stateDir(), "no-workspace", "transcripts");
}

function userKey(message: TranscriptMessage) {
  if (message.role !== "user") return "";
  const id = typeof message.id === "string" ? message.id.trim() : "";
  return id || message.text;
}

/** Merge orphan no-workspace turns missing from workspace jsonl (promote/clear). */
function mergeTranscriptMessages(
  primary: TranscriptMessage[],
  orphan: TranscriptMessage[],
): { messages: TranscriptMessage[]; changed: boolean } {
  if (orphan.length === 0) return { messages: primary, changed: false };
  const have = new Set(primary.filter((m) => m.role === "user").map(userKey).filter(Boolean));
  const missing: TranscriptMessage[] = [];
  for (let i = 0; i < orphan.length; i++) {
    const row = orphan[i]!;
    if (row.role !== "user") continue;
    const key = userKey(row);
    if (!key || have.has(key)) continue;
    have.add(key);
    missing.push(row);
    const next = orphan[i + 1];
    if (next?.role === "assistant") missing.push(next);
  }
  if (missing.length === 0) return { messages: primary, changed: false };
  if (primary.length === 0) return { messages: missing, changed: true };

  const result = [...primary];
  for (let i = 0; i < missing.length; ) {
    const user = missing[i]!;
    const asst = missing[i + 1]?.role === "assistant" ? missing[i + 1]! : null;
    const stamp =
      asst && typeof (asst as { startedAt?: unknown }).startedAt === "number"
        ? ((asst as { startedAt: number }).startedAt)
        : asst && typeof (asst as { endedAt?: unknown }).endedAt === "number"
          ? ((asst as { endedAt: number }).endedAt)
          : 0;
    let idx = result.length;
    if (stamp > 0) {
      for (let j = 0; j < result.length; j++) {
        const row = result[j]!;
        if (row.role !== "assistant") continue;
        const at =
          typeof (row as { startedAt?: unknown }).startedAt === "number"
            ? ((row as { startedAt: number }).startedAt)
            : 0;
        if (at > stamp) {
          idx = j > 0 && result[j - 1]?.role === "user" ? j - 1 : j;
          break;
        }
      }
    }
    const chunk = asst ? [user, asst] : [user];
    result.splice(idx, 0, ...chunk);
    i += asst ? 2 : 1;
  }
  return { messages: result, changed: true };
}

async function parseMessagesFromRaw(raw: string): Promise<TranscriptMessage[]> {
  const messages: TranscriptMessage[] = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line) as TranscriptMessage;
      if (row.role === "user" && typeof row.text === "string") {
        const images = Array.isArray((row as { images?: unknown }).images)
          ? ((row as { images: unknown[] }).images).filter((v): v is string => typeof v === "string" && v.length > 0)
          : [];
        const files = Array.isArray((row as { files?: unknown }).files)
          ? ((row as { files: unknown[] }).files).filter((v): v is string => typeof v === "string" && v.length > 0)
          : [];
        const id =
          typeof (row as { id?: unknown }).id === "string" && (row as { id: string }).id.trim()
            ? (row as { id: string }).id.trim()
            : undefined;
        const startedAt =
          typeof (row as { startedAt?: unknown }).startedAt === "number"
            ? (row as { startedAt: number }).startedAt
            : undefined;
        messages.push({
          role: "user",
          text: row.text,
          ...(id ? { id } : {}),
          ...(images.length ? { images } : {}),
          ...(files.length ? { files } : {}),
          ...(startedAt !== undefined ? { startedAt } : {}),
        });
      } else if (row.role === "assistant" && typeof row.text === "string") {
        const steps = Array.isArray(row.steps) ? row.steps.flatMap(readStep) : [];
        const thought = typeof row.thought === "string" ? row.thought : "";
        const rawParts = Array.isArray((row as { parts?: unknown }).parts)
          ? ((row as { parts: TranscriptPart[] }).parts)
          : undefined;
        const parts = partsFromLegacy({ text: row.text, thought, steps, parts: rawParts });
        const startedAt = typeof (row as { startedAt?: unknown }).startedAt === "number"
          ? (row as { startedAt: number }).startedAt
          : undefined;
        const endedAt = typeof (row as { endedAt?: unknown }).endedAt === "number"
          ? (row as { endedAt: number }).endedAt
          : undefined;
        messages.push({
          role: "assistant",
          text: row.text,
          thought,
          steps,
          parts,
          ...(startedAt !== undefined ? { startedAt } : {}),
          ...(endedAt !== undefined ? { endedAt } : {}),
        });
      }
    } catch {
      continue;
    }
  }
  return messages;
}

async function parseMessagesFile(file: string): Promise<TranscriptMessage[] | null> {
  let raw = "";
  try {
    raw = await readFile(file, "utf8");
  } catch {
    return null;
  }
  return parseMessagesFromRaw(raw);
}

/** Bytes to scan from EOF when opening a chat with a message tail. */
const TAIL_READ_BYTES = 768_000;

export const TRANSCRIPT_OPEN_TAIL = 40;

export type TranscriptPage = {
  messages: TranscriptMessage[];
  hasMoreOlder: boolean;
  total: number;
};

async function readFileTailText(file: string, maxBytes: number): Promise<{ text: string; truncated: boolean } | null> {
  try {
    const info = await stat(file);
    if (info.size <= maxBytes) {
      return { text: await readFile(file, "utf8"), truncated: false };
    }
    const fh = await fsOpen(file, "r");
    try {
      const start = info.size - maxBytes;
      const buf = Buffer.alloc(maxBytes);
      await fh.read(buf, 0, maxBytes, start);
      let text = buf.toString("utf8");
      const firstNl = text.indexOf("\n");
      if (firstNl >= 0) text = text.slice(firstNl + 1);
      return { text, truncated: true };
    } finally {
      await fh.close();
    }
  } catch {
    return null;
  }
}

function sliceTail(messages: TranscriptMessage[], tail: number | null | undefined): TranscriptPage {
  const total = messages.length;
  if (tail == null || tail <= 0 || total <= tail) {
    return { messages, hasMoreOlder: false, total };
  }
  return {
    messages: messages.slice(total - tail),
    hasMoreOlder: true,
    total,
  };
}

/** Full transcript with orphan merge (edit/truncate/self-heal). */
export async function readMessages(id: string): Promise<TranscriptMessage[] | null> {
  try {
    await ensureJsonlImported();
    const page = await dbGetMessages(id, { tail: null });
    if (page && page.messages.length > 0) return page.messages;
  } catch {
    // fall through to jsonl
  }
  const primaryFile = fileFor(id);
  if (!primaryFile) return null;
  const primary = (await parseMessagesFile(primaryFile)) ?? [];
  const orphanDir = noWorkspaceTranscriptsDir();
  const sameBucket = path.resolve(phoneTranscriptsDir()) === path.resolve(orphanDir);
  const orphanFile = sameBucket ? null : fileFor(id, orphanDir);
  const orphan = orphanFile ? ((await parseMessagesFile(orphanFile)) ?? []) : [];
  const merged = mergeTranscriptMessages(primary, orphan);
  if (merged.changed) {
    // Self-heal workspace jsonl so the next hydrate does not depend on no-workspace.
    await rewriteMessages(id, merged.messages).catch(() => undefined);
  }
  return merged.messages.length > 0 ? merged.messages : null;
}

/** Fast open path: last N messages without full-file + orphan merge when file is large. */
export async function readMessagesPage(id: string, tail = TRANSCRIPT_OPEN_TAIL): Promise<TranscriptPage | null> {
  try {
    await ensureJsonlImported();
    const page = await dbGetMessages(id, { tail });
    if (page && page.messages.length > 0) return page;
  } catch {
    // fall through to jsonl
  }
  const primaryFile = fileFor(id);
  if (!primaryFile || tail <= 0) return null;
  const capped = Math.max(1, Math.floor(tail));

  // Promote can leave turns only under no-workspace/. Fast tail must not skip that merge.
  const orphanDir = noWorkspaceTranscriptsDir();
  const sameBucket = path.resolve(phoneTranscriptsDir()) === path.resolve(orphanDir);
  const orphanFile = sameBucket ? null : fileFor(id, orphanDir);
  let orphanExists = false;
  if (orphanFile) {
    try {
      await stat(orphanFile);
      orphanExists = true;
    } catch {
      orphanExists = false;
    }
  }

  try {
    const info = await stat(primaryFile);
    // Small files, or any orphan pending: exact full read + heal, then slice.
    if (info.size <= TAIL_READ_BYTES || orphanExists) {
      const all = (await readMessages(id)) ?? [];
      if (all.length === 0) return { messages: [], hasMoreOlder: false, total: 0 };
      return sliceTail(all, capped);
    }
  } catch {
    // Missing primary — still try orphan via full merge.
    if (orphanExists) {
      const all = (await readMessages(id)) ?? [];
      if (all.length === 0) return { messages: [], hasMoreOlder: false, total: 0 };
      return sliceTail(all, capped);
    }
    return null;
  }

  const tip = await readFileTailText(primaryFile, TAIL_READ_BYTES);
  if (!tip) return null;
  const parsed = await parseMessagesFromRaw(tip.text);
  const page = sliceTail(parsed, capped);
  return {
    messages: page.messages,
    hasMoreOlder: tip.truncated || page.hasMoreOlder,
    total: tip.truncated ? page.total + capped : page.total,
  };
}

function readStep(item: unknown): TranscriptStep[] {
  if (!item || typeof item !== "object") return [];
  const step = item as Partial<TranscriptStep>;
  if (typeof step.id !== "string" || typeof step.title !== "string") return [];
  return [
    {
      id: step.id,
      title: step.title,
      kind: typeof step.kind === "string" ? step.kind : "other",
      status: typeof step.status === "string" ? step.status : "completed",
      paths: Array.isArray(step.paths) ? step.paths.filter((value) => typeof value === "string") : [],
    },
  ];
}

export async function appendMessages(id: string, messages: TranscriptMessage[]) {
  const file = fileFor(id);
  if (!file || messages.length === 0) return;
  try {
    const workspace = requireWorkspace();
    await dbAppendMessages(id, workspace, messages);
  } catch {
    // DB optional during early boot / no workspace
  }
  await mkdir(phoneTranscriptsDir(), { recursive: true });
  await appendFile(file, `${messages.map((message) => JSON.stringify(message)).join("\n")}\n`);
}

/** Atomically rewrite the phone transcript (edit/resend truncate). */
export async function rewriteMessages(id: string, messages: TranscriptMessage[]) {
  const file = fileFor(id);
  if (!file) return;
  try {
    const workspace = requireWorkspace();
    await dbReplaceMessages(id, workspace, messages);
  } catch {
    // DB optional
  }
  await mkdir(phoneTranscriptsDir(), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  const body =
    messages.length === 0
      ? ""
      : `${messages.map((message) => JSON.stringify(message)).join("\n")}\n`;
  await writeFile(temp, body);
  await rename(temp, file);
}

export async function truncateMessages(id: string, keepCount: number) {
  const rows = (await readMessages(id)) ?? [];
  const keep = Math.max(0, Math.min(keepCount, rows.length));
  await rewriteMessages(id, rows.slice(0, keep));
  return keep;
}

export async function removeMessages(id: string) {
  const file = fileFor(id);
  if (!file) return;
  await dbClearMessages(id).catch(() => undefined);
  await rm(file, { force: true });
}

export async function renameMessages(from: string, to: string) {
  const source = fileFor(from);
  const target = fileFor(to);
  if (!source || !target || from === to) return;
  try {
    await rename(source, target);
  } catch {
    // Missing transcript is fine for a brand-new local id.
  }
}
