import { readdir, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

import type { TranscriptMessage } from "@/lib/chat-record";
import { readHostMessages } from "@/lib/host-transcript";
import { readMessages, removeMessages } from "@/lib/transcript";

export type Thread = {
  id: string;
  title: string;
  updatedAt: string;
  prompts: string[];
  messages: TranscriptMessage[];
};

const HISTORY = "/root/.grok/sessions/%2Froot/prompt_history.jsonl";
const STORE = "/root/.cursor-phone/threads.json";
const HOST = "/root/.grok/agent-host/sessions";
const TOMBSTONE = "/root/.cursor-phone/deleted-threads.json";
const ACTIVE = "/root/.grok/active_sessions.json";

function titleFrom(prompt: string) {
  const line = prompt.replace(/\s+/g, " ").trim();
  if (!line) return "Новий тред";
  return line.length > 72 ? `${line.slice(0, 72)}…` : line;
}

async function readPhoneThreads(): Promise<Thread[]> {
  try {
    const raw = await readFile(STORE, "utf8");
    const parsed = JSON.parse(raw) as Thread[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function readHistory(): Promise<Thread[]> {
  let raw = "";
  try {
    raw = await readFile(HISTORY, "utf8");
  } catch {
    return [];
  }

  const grouped = new Map<string, Thread>();
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    let row: { session_id?: string; prompt?: string; timestamp?: string; is_bash?: boolean };
    try {
      row = JSON.parse(line) as typeof row;
    } catch {
      continue;
    }
    if (!row.session_id || row.is_bash || !row.prompt?.trim()) continue;
    const current = grouped.get(row.session_id) ?? {
      id: row.session_id,
      title: titleFrom(row.prompt),
      updatedAt: row.timestamp ?? "",
      prompts: [],
      messages: [],
    };
    current.prompts.push(row.prompt.trim());
    if ((row.timestamp ?? "") > current.updatedAt) current.updatedAt = row.timestamp ?? "";
    grouped.set(row.session_id, current);
  }
  return [...grouped.values()];
}

async function readHostThreads(): Promise<Thread[]> {
  let names: string[] = [];
  try {
    names = await readdir(HOST);
  } catch {
    return [];
  }
  const threads: Thread[] = [];
  for (const id of names) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) continue;
    try {
      const meta = JSON.parse(await readFile(path.join(HOST, id, "meta.json"), "utf8")) as {
        title?: string;
        updatedAtMs?: number;
        createdAtMs?: number;
        isArchived?: boolean;
      };
      if (meta.isArchived) continue;
      const stamp = meta.updatedAtMs || meta.createdAtMs || 0;
      threads.push({
        id,
        title: meta.title?.trim() || "Новий тред",
        updatedAt: stamp ? new Date(stamp).toISOString() : "",
        prompts: [],
        messages: [],
      });
    } catch {
      continue;
    }
  }
  return threads;
}

async function readDeleted(): Promise<string[]> {
  try {
    const parsed = JSON.parse(await readFile(TOMBSTONE, "utf8")) as string[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function listThreads(): Promise<Thread[]> {
  const [phone, history, host, deleted] = await Promise.all([
    readPhoneThreads(),
    readHistory(),
    readHostThreads(),
    readDeleted(),
  ]);
  const hidden = new Set(deleted);
  const merged = new Map<string, Thread>();

  for (const thread of [...history, ...phone, ...host]) {
    if (hidden.has(thread.id)) continue;
    const existing = merged.get(thread.id);
    if (!existing) {
      merged.set(thread.id, {
        ...thread,
        title: thread.title || titleFrom(thread.prompts[0] ?? ""),
        prompts: [...thread.prompts],
        messages: [],
      });
      continue;
    }
    const prompts = [...existing.prompts];
    for (const prompt of thread.prompts) {
      if (!prompts.includes(prompt)) prompts.push(prompt);
    }
    merged.set(thread.id, {
      id: thread.id,
      title:
        (thread.title && thread.title !== "Новий тред" ? thread.title : "") ||
        existing.title,
      updatedAt: existing.updatedAt > thread.updatedAt ? existing.updatedAt : thread.updatedAt,
      prompts,
      messages: [],
    });
  }

  const listed = [...merged.values()].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, 80);
  return Promise.all(listed.map(attachMessages));
}

async function attachMessages(thread: Thread): Promise<Thread> {
  const stored = await readMessages(thread.id);
  if (stored?.some((message) => message.role === "assistant" && message.text.trim())) {
    return { ...thread, messages: stored };
  }
  const hosted = readHostMessages(thread.id);
  if (hosted && hosted.length > 0) return { ...thread, messages: hosted };
  let summary = "";
  try {
    summary = (await readFile(path.join(HOST, thread.id, "grok-last-turn-summary"), "utf8")).trim();
  } catch {
    summary = "";
  }
  const messages: TranscriptMessage[] = thread.prompts.map((text) => ({ role: "user", text }));
  if (summary) messages.push({ role: "assistant", text: summary, thought: "", steps: [] });
  return { ...thread, messages };
}

export async function rememberThread(id: string, prompt: string) {
  if (!id || !prompt.trim()) return;
  if ((await readDeleted()).includes(id)) return;
  const threads = await readPhoneThreads();
  const now = new Date().toISOString();
  const found = threads.find((thread) => thread.id === id);
  if (found) {
    found.prompts.push(prompt.trim());
    found.updatedAt = now;
    if (!found.title || found.title === "Новий тред") found.title = titleFrom(prompt);
  } else {
    threads.unshift({
      id,
      title: titleFrom(prompt),
      updatedAt: now,
      prompts: [prompt.trim()],
      messages: [],
    });
  }
  await mkdir(path.dirname(STORE), { recursive: true });
  await writeFile(STORE, JSON.stringify(threads.slice(0, 80), null, 2));
}

export async function promptsFor(id: string) {
  const threads = await listThreads();
  return threads.find((thread) => thread.id === id)?.prompts ?? [];
}

async function openInTui(id: string) {
  try {
    const rows = JSON.parse(await readFile(ACTIVE, "utf8")) as { session_id?: string }[];
    return Array.isArray(rows) && rows.some((row) => row.session_id === id);
  } catch {
    return false;
  }
}

export async function deleteThread(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Невідомий тред");
  if (await openInTui(id)) {
    throw new Error("Цей тред зараз відкритий у TUI. Закрий його там, тоді видалиш.");
  }
  await rm(path.join(HOST, id), { recursive: true, force: true });
  await removeMessages(id);
  const deleted = await readDeleted();
  if (!deleted.includes(id)) deleted.push(id);
  await mkdir(path.dirname(TOMBSTONE), { recursive: true });
  await writeFile(TOMBSTONE, JSON.stringify(deleted.slice(-200), null, 2));
  const phone = (await readPhoneThreads()).filter((thread) => thread.id !== id);
  await writeFile(STORE, JSON.stringify(phone, null, 2));
}
