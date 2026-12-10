import { appendFile, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import type { TranscriptMessage, TranscriptPart, TranscriptStep } from "@/lib/chat-record";
import { partsFromLegacy } from "@/lib/assistant-parts";
import { phoneTranscriptsDir, stateDir } from "@/lib/runtime-config";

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

async function parseMessagesFile(file: string): Promise<TranscriptMessage[] | null> {
  let raw = "";
  try {
    raw = await readFile(file, "utf8");
  } catch {
    return null;
  }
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
        messages.push({
          role: "user",
          text: row.text,
          ...(id ? { id } : {}),
          ...(images.length ? { images } : {}),
          ...(files.length ? { files } : {}),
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

export async function readMessages(id: string): Promise<TranscriptMessage[] | null> {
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
  await mkdir(phoneTranscriptsDir(), { recursive: true });
  await appendFile(file, `${messages.map((message) => JSON.stringify(message)).join("\n")}\n`);
}

/** Atomically rewrite the phone transcript (edit/resend truncate). */
export async function rewriteMessages(id: string, messages: TranscriptMessage[]) {
  const file = fileFor(id);
  if (!file) return;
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
