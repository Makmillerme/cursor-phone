import { appendFile, mkdir, readFile, rm } from "node:fs/promises";
import { rename } from "node:fs/promises";
import path from "node:path";

import type { TranscriptMessage, TranscriptPart, TranscriptStep } from "@/lib/chat-record";
import { partsFromLegacy } from "@/lib/assistant-parts";
import { phoneTranscriptsDir } from "@/lib/runtime-config";

const DIR = phoneTranscriptsDir();

function fileFor(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return path.join(DIR, `${id}.jsonl`);
}

export async function readMessages(id: string): Promise<TranscriptMessage[] | null> {
  const file = fileFor(id);
  if (!file) return null;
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
        messages.push({
          role: "user",
          text: row.text,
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
  await mkdir(DIR, { recursive: true });
  await appendFile(file, `${messages.map((message) => JSON.stringify(message)).join("\n")}\n`);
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
