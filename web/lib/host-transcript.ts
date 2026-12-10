import { readFileSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import type { TranscriptMessage } from "@/lib/chat-record";
import { agentHostSessionsDir, requireWorkspace } from "@/lib/runtime-config";

type SqliteDb = {
  prepare(sql: string): { all(): { value: unknown }[] };
  close(): void;
};

function openDatabase(file: string) {
  const load = (process as unknown as { getBuiltinModule?: (name: string) => { DatabaseSync: new (filename: string, options?: { readOnly?: boolean }) => SqliteDb } }).getBuiltinModule;
  if (!load) throw new Error("sqlite unavailable");
  const sqlite = load("node:" + "sqlite");
  return new sqlite.DatabaseSync(`file:${file}?mode=ro`, { readOnly: true });
}

const HOST = agentHostSessionsDir();
function historyFile() {
  return path.join(
    os.homedir(),
    ".grok",
    "sessions",
    encodeURIComponent(requireWorkspace().replaceAll("\\", "/")),
    "prompt_history.jsonl",
  );
}

type Timed = { at: number; role: "user" | "assistant"; text: string };
type Cache = { stamp: string; messages: TranscriptMessage[] };

const cache = new Map<string, Cache>();

function sliceJson(text: string, start: number) {
  if (text[start] !== "{") return "";
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return "";
}

function parseAt(text: string, marker: string) {
  const start = text.indexOf(marker);
  if (start < 0) return null;
  const json = sliceJson(text, start);
  if (!json) return null;
  try {
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function cleanUserPrompt(text: string) {
  const raw = text.trim();
  if (!raw.startsWith("[Cursor Mobile environment]")) return raw;
  const parts = raw.split("\n\n");
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const part = parts[i]?.trim() ?? "";
    if (!part || part.startsWith("[") || part.startsWith("workspace:")) continue;
    if (part.startsWith("-") && part.includes("workspace:")) continue;
    return part;
  }
  return raw;
}

function userQueries(id: string): Timed[] {
  let raw = "";
  try {
    raw = readFileSync(historyFile(), "utf8");
  } catch {
    return [];
  }
  const rows: Timed[] = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    let row: { session_id?: string; prompt?: string; timestamp?: string; is_bash?: boolean };
    try {
      row = JSON.parse(line) as typeof row;
    } catch {
      continue;
    }
    if (row.session_id !== id || row.is_bash || !row.prompt?.trim()) continue;
    const at = Date.parse(row.timestamp ?? "");
    const text = cleanUserPrompt(row.prompt);
    if (!text) continue;
    rows.push({ at: Number.isFinite(at) ? at : 0, role: "user", text });
  }
  return rows;
}

function assistantText(message: Record<string, unknown>) {
  const content = message.content;
  if (!Array.isArray(content)) return "";
  const parts = content.flatMap((part) => {
    if (!part || typeof part !== "object") return [];
    const row = part as { type?: unknown; text?: unknown };
    if (row.type !== "text" || typeof row.text !== "string") return [];
    const text = row.text.trim();
    return text ? [text] : [];
  });
  return parts.join("\n\n").slice(0, 30_000);
}

function assistantTime(message: Record<string, unknown>) {
  const options = message.providerOptions;
  if (!options || typeof options !== "object") return 0;
  const cursor = (options as { cursor?: unknown }).cursor;
  if (!cursor || typeof cursor !== "object") return 0;
  const stamp = (cursor as { pendingToolCallStartedAtMs?: unknown }).pendingToolCallStartedAtMs;
  return typeof stamp === "number" ? stamp : 0;
}

function assistantTurns(file: string): Timed[] {
  const db = openDatabase(file);
  try {
    const rows = db.prepare("SELECT value FROM cursorDiskKV").all() as { value: unknown }[];
    const turns: Timed[] = [];
    const seen = new Set<string>();
    for (const row of rows) {
      const value = row.value;
      const text =
        value instanceof Uint8Array
          ? Buffer.from(value).toString("utf8")
          : typeof value === "string"
            ? value
            : "";
      const message = parseAt(text, '{"id":"msg_') ?? parseAt(text, '{"role":"assistant"');
      if (!message || message.role !== "assistant") continue;
      const id = typeof message.id === "string" ? message.id : "";
      if (id && seen.has(id)) continue;
      if (id) seen.add(id);
      const body = assistantText(message);
      if (!body) continue;
      turns.push({ at: assistantTime(message), role: "assistant", text: body });
    }
    return turns;
  } finally {
    db.close();
  }
}

function stampFor(file: string) {
  const main = statSync(file);
  let wal = 0;
  let walSize = 0;
  try {
    const extra = statSync(`${file}-wal`);
    wal = extra.mtimeMs;
    walSize = extra.size;
  } catch {
    wal = 0;
  }
  return `${main.mtimeMs}:${main.size}:${wal}:${walSize}`;
}

export function readHostMessages(id: string): TranscriptMessage[] | null {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const file = path.join(HOST, id, "session.sqlite");
  let stamp = "";
  try {
    stamp = stampFor(file);
  } catch {
    return null;
  }
  const known = cache.get(id);
  if (known?.stamp === stamp) return known.messages;

  let assistants: Timed[] = [];
  try {
    assistants = assistantTurns(file);
  } catch {
    return null;
  }
  if (assistants.length === 0) {
    cache.set(id, { stamp, messages: [] });
    return null;
  }
  let lastAssistantAt = 0;
  const timedAssistants = assistants.map((item) => {
    if (item.at > 0) {
      lastAssistantAt = item.at;
      return item;
    }
    lastAssistantAt += 1;
    return { ...item, at: lastAssistantAt };
  });
  const merged = [...userQueries(id), ...timedAssistants].sort(
    (a, b) => a.at - b.at || (a.role === "user" ? -1 : 1),
  );
  const messages: TranscriptMessage[] = merged.map((item) =>
    item.role === "user"
      ? {
          role: "user",
          text: item.text,
          ...(item.at > 0 ? { startedAt: item.at } : {}),
        }
      : {
          role: "assistant",
          text: item.text,
          thought: "",
          steps: [],
          ...(item.at > 0 ? { startedAt: item.at } : {}),
        },
  );
  cache.set(id, { stamp, messages });
  return messages;
}
