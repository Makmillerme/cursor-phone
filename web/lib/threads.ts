import { readdir, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type { TranscriptMessage } from "@/lib/chat-record";
import { readHostMessages } from "@/lib/host-transcript";
import {
  agentHostSessionsDir,
  grokActiveSessionsFile,
  phoneThreadsFile,
  phoneTombstoneFile,
  phoneThreadListCacheFile,
  requireWorkspace,
} from "@/lib/runtime-config";
import { workspacePathAliases } from "@/lib/workspace-roots";
import { dbGetThread, dbListThreads, dbSoftDeleteThread, dbTouchThread, ensureJsonlImported } from "@/lib/chat-db";
import { readMessages, readMessagesPage, removeMessages, renameMessages, TRANSCRIPT_OPEN_TAIL, truncateMessages } from "@/lib/transcript";

export type Thread = {
  id: string;
  title: string;
  updatedAt: string;
  prompts: string[];
  messages: TranscriptMessage[];
  /** Persisted ACP mode for this thread. */
  modeId?: string;
  /** Persisted ACP config snapshot (model / effort / fast). */
  config?: Record<string, string>;
  /** After edit/resend: prefer phone transcript of this length over richer host. */
  conversationCut?: { keepMessages: number; at: number };
  /** True when open used a message tail and older turns exist on disk. */
  hasMoreOlder?: boolean;
};

function encodeCwdKey(cwd: string) {
  return encodeURIComponent(cwd.replaceAll("\\", "/"));
}

function historyFile() {
  return path.join(
    os.homedir(),
    ".grok",
    "sessions",
    encodeCwdKey(requireWorkspace()),
    "prompt_history.jsonl",
  );
}

function storeFile() {
  return phoneThreadsFile();
}

function tombstoneFile() {
  return phoneTombstoneFile();
}

const HOST = agentHostSessionsDir();
const ACTIVE = grokActiveSessionsFile();

function titleFrom(prompt: string) {
  const line = prompt.replace(/\s+/g, " ").trim();
  if (!line) return "Новий тред";
  return line.length > 72 ? `${line.slice(0, 72)}…` : line;
}

async function readPhoneThreads(): Promise<Thread[]> {
  try {
    const raw = await readFile(storeFile(), "utf8");
    const parsed = JSON.parse(raw) as Thread[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function readHistory(): Promise<Thread[]> {
  let raw = "";
  try {
    raw = await readFile(historyFile(), "utf8");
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
  let root = "";
  try {
    root = requireWorkspace();
  } catch {
    return [];
  }
  const norm = (value: string) => value.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
  const rootKeys = new Set(workspacePathAliases(root).map(norm));
  const ids = names.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  const threads: Thread[] = [];
  const chunk = 64;
  for (let i = 0; i < ids.length; i += chunk) {
    const part = await Promise.all(
      ids.slice(i, i + chunk).map(async (id) => {
        try {
          const meta = JSON.parse(await readFile(path.join(HOST, id, "meta.json"), "utf8")) as {
            title?: string;
            updatedAtMs?: number;
            createdAtMs?: number;
            isArchived?: boolean;
            cwd?: string;
            workspacePath?: string;
            workspace?: string;
            workspacePaths?: string[];
          };
          if (meta.isArchived) return null;
          const owners = [
            meta.cwd,
            meta.workspacePath,
            meta.workspace,
            ...(Array.isArray(meta.workspacePaths) ? meta.workspacePaths : []),
          ].filter((value): value is string => typeof value === "string" && value.length > 0);
          if (!owners.some((owner) => rootKeys.has(norm(owner)))) return null;
          const stamp = meta.updatedAtMs || meta.createdAtMs || 0;
          return {
            id,
            title: meta.title?.trim() || "Новий тред",
            updatedAt: stamp ? new Date(stamp).toISOString() : "",
            prompts: [] as string[],
            messages: [] as Thread["messages"],
          } satisfies Thread;
        } catch {
          return null;
        }
      }),
    );
    for (const item of part) if (item) threads.push(item);
  }
  return threads;
}

async function readDeleted(): Promise<string[]> {
  try {
    const parsed = JSON.parse(await readFile(tombstoneFile(), "utf8")) as string[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function listThreadSummaries(): Promise<Thread[]> {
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

  return [...merged.values()]
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
    .slice(0, 80)
    .map((thread) => ({
      id: thread.id,
      title: thread.title || titleFrom(thread.prompts[0] ?? ""),
      updatedAt: thread.updatedAt,
      // List payload stays light — full prompts/messages load via GET ?id=
      prompts: [] as string[],
      messages: [] as Thread["messages"],
    }));
}

type ThreadListCache = {
  key: string;
  at: number;
  hasValue: boolean;
  value: Thread[];
  inflight: Promise<Thread[]> | null;
  generation: number;
};

const threadListGlobal = globalThis as unknown as { cursorPhoneThreadList?: ThreadListCache };

function threadListCache(): ThreadListCache {
  if (!threadListGlobal.cursorPhoneThreadList) {
    threadListGlobal.cursorPhoneThreadList = {
      key: "",
      at: 0,
      hasValue: false,
      value: [],
      inflight: null,
      generation: 0,
    };
  }
  const slot = threadListGlobal.cursorPhoneThreadList;
  if (typeof slot.generation !== "number") slot.generation = 0;
  return slot;
}

async function readThreadListSnapshot(key: string): Promise<Thread[] | null> {
  try {
    const parsed = JSON.parse(await readFile(phoneThreadListCacheFile(), "utf8")) as {
      key?: string;
      threads?: Thread[];
    };
    if (parsed.key !== key || !Array.isArray(parsed.threads)) return null;
    return parsed.threads.map((thread) => ({ ...thread, messages: [] }));
  } catch {
    return null;
  }
}

function writeThreadListSnapshot(key: string, threads: Thread[]) {
  const payload = JSON.stringify({
    key,
    at: Date.now(),
    threads: threads.map((thread) => ({ ...thread, messages: [] })),
  });
  void mkdir(path.dirname(phoneThreadListCacheFile()), { recursive: true })
    .then(() => writeFile(phoneThreadListCacheFile(), payload))
    .catch(() => undefined);
}

function refreshThreadList(slot: ThreadListCache, key: string) {
  if (slot.inflight) return;
  const generation = slot.generation;
  const pending = listThreadSummaries()
    .then((value) => {
      if (threadListCache().key !== key || slot.generation !== generation) return value;
      slot.key = key;
      slot.at = Date.now();
      slot.value = value;
      slot.hasValue = true;
      writeThreadListSnapshot(key, value);
      return value;
    })
    .finally(() => {
      if (slot.inflight === pending) slot.inflight = null;
    });
  slot.inflight = pending;
}

export async function listThreads(): Promise<Thread[]> {
  const key = requireWorkspace();
  try {
    const fromDb = await dbListThreads(key);
    if (fromDb && fromDb.length > 0) {
      const slot = threadListCache();
      slot.key = key;
      slot.value = fromDb.map((thread) => ({ ...thread, messages: [] as TranscriptMessage[] }));
      slot.hasValue = true;
      slot.at = Date.now();
      writeThreadListSnapshot(key, slot.value);
      return slot.value;
    }
  } catch {
    // fall through to json/cache path
  }
  const slot = threadListCache();
  if (slot.key !== key) {
    slot.key = key;
    slot.at = 0;
    slot.hasValue = false;
    slot.value = [];
    slot.inflight = null;
    const snap = await readThreadListSnapshot(key);
    if (snap) {
      const deleted = new Set(await readDeleted());
      slot.value = snap.filter((thread) => !deleted.has(thread.id));
      slot.at = 1;
      slot.hasValue = true;
    }
  }
  if (slot.hasValue) {
    if (Date.now() - slot.at > 4_000) refreshThreadList(slot, key);
    if (slot.value.length === 0 && slot.inflight) return slot.inflight;
    return slot.value;
  }
  if (slot.inflight) return slot.inflight;
  refreshThreadList(slot, key);
  if (!slot.inflight) return [];
  return slot.inflight;
}

export function invalidateThreadList(removedId?: string) {
  const slot = threadListCache();
  slot.generation += 1;
  slot.at = 0;
  slot.inflight = null;
  if (removedId) {
    slot.value = slot.value.filter((thread) => thread.id !== removedId);
    slot.hasValue = true;
    if (slot.key) writeThreadListSnapshot(slot.key, slot.value);
    return;
  }
  slot.hasValue = false;
}

export type GetThreadOptions = {
  /** Last N messages for fast open. null = full transcript. */
  tail?: number | null;
};

export async function getThread(id: string, options?: GetThreadOptions): Promise<Thread | null> {
  const key = requireWorkspace();
  const tail =
    options && "tail" in options
      ? options.tail
      : TRANSCRIPT_OPEN_TAIL;
  try {
    const fromDb = await dbGetThread(key, id, { tail });
    if (fromDb) {
      return {
        id: fromDb.id,
        title: fromDb.title,
        updatedAt: fromDb.updatedAt,
        prompts: fromDb.prompts,
        messages: fromDb.messages,
        modeId: fromDb.modeId,
        config: fromDb.config,
        hasMoreOlder: fromDb.hasMoreOlder,
      };
    }
  } catch {
    // fall through
  }
  const listed = await listThreads();
  const summary = listed.find((item) => item.id === id);
  if (!summary) return null;

  // List cache strips prompts for payload size; reload full prompts for open/hydrate.
  const [phone, history] = await Promise.all([readPhoneThreads(), readHistory()]);
  const phoneRow = phone.find((item) => item.id === id);
  const historyRow = history.find((item) => item.id === id);
  // Phone store holds clean user text; history often prefixes the same turns with env rules.
  const prompts =
    phoneRow && phoneRow.prompts.length > 0
      ? [...phoneRow.prompts]
      : [...(historyRow?.prompts ?? [])];
  const title =
    (phoneRow?.title && phoneRow.title !== "Новий тред" ? phoneRow.title : "") ||
    (summary.title && summary.title !== "Новий тред" ? summary.title : "") ||
    titleFrom(prompts[0] ?? "");
  const stamps = [phoneRow?.updatedAt, historyRow?.updatedAt, summary.updatedAt].filter(
    (value): value is string => Boolean(value),
  );
  const updatedAt = stamps.sort().at(-1) || summary.updatedAt;

  return attachMessages(
    {
      id,
      title: title || "Новий тред",
      updatedAt,
      prompts,
      messages: [],
    },
    { tail },
  );
}

async function attachMessages(
  thread: Thread,
  options?: { tail?: number | null },
): Promise<Thread> {
  const tail = options?.tail;
  // Fast open: last N phone messages only (skip host merge — Mobile source of truth is phone jsonl).
  if (tail != null && tail > 0) {
    const page = await readMessagesPage(thread.id, tail);
    if (page && page.messages.length > 0) {
      return {
        ...thread,
        messages: page.messages,
        hasMoreOlder: page.hasMoreOlder,
      };
    }
    // Empty page — fall through to full merge (prompts / host summary).
  }

  const stored = await readMessages(thread.id);
  const hosted = readHostMessages(thread.id);
  // Edit/resend cut: phone jsonl is source of truth — never let richer host revive the truncated tail
  // (length equality was wrong once the resend appended new turns).
  if (thread.conversationCut) {
    return { ...thread, messages: stored ?? [] };
  }

  const score = (messages: TranscriptMessage[] | null | undefined) => {
    let users = 0;
    let assistants = 0;
    let assistantChars = 0;
    let withParts = 0;
    let withImages = 0;
    for (const message of messages ?? []) {
      if (message.role === "user") {
        users += 1;
        if (Array.isArray(message.images) && message.images.length > 0) withImages += 1;
      }
      if (message.role === "assistant" && message.text.trim()) {
        assistants += 1;
        assistantChars += message.text.length;
      }
      if (
        message.role === "assistant" &&
        Array.isArray(message.parts) &&
        message.parts.length > 0
      ) {
        withParts += 1;
      }
    }
    return { users, assistants, assistantChars, withParts, withImages, total: messages?.length ?? 0 };
  };

  const carryUserMedia = (primary: TranscriptMessage[], secondary: TranscriptMessage[] | null | undefined) => {
    if (!secondary?.length) return primary;
    const secondaryUsers = secondary.filter((message) => message.role === "user");
    let index = 0;
    return primary.map((message) => {
      if (message.role !== "user") return message;
      const other = secondaryUsers[index++];
      if (!other || other.role !== "user") return message;
      const primaryImages = Array.isArray(message.images) ? message.images : [];
      const primaryFiles = Array.isArray(message.files) ? message.files : [];
      const images = Array.isArray(other.images) ? other.images : [];
      const files = Array.isArray(other.files) ? other.files : [];
      const richerImages = images.length > primaryImages.length ? images : primaryImages;
      const richerFiles = files.length > primaryFiles.length ? files : primaryFiles;
      if (!richerImages.length && !richerFiles.length) return message;
      if (richerImages === primaryImages && richerFiles === primaryFiles) return message;
      return {
        ...message,
        ...(richerImages.length ? { images: richerImages } : {}),
        ...(richerFiles.length ? { files: richerFiles } : {}),
      };
    });
  };

  const phone = score(stored);
  const host = score(hosted);
  const phoneHasAssistant = phone.assistants > 0;
  // Phone jsonl keeps chronological parts (tools interleaved with text). Host sqlite is
  // flatter — prefer phone whenever it has structured parts so shell/tool order survives hydrate.
  if (stored && phone.withParts > 0 && phoneHasAssistant) {
    return { ...thread, messages: stored };
  }
  // Prefer phone when it alone keeps user attachment previews.
  if (stored && phone.withImages > 0 && phone.withImages >= host.withImages) {
    if (!hosted || host.assistants <= phone.assistants) {
      return { ...thread, messages: stored };
    }
  }
  const hostRicher =
    !!hosted &&
    hosted.length > 0 &&
    (host.users > phone.users ||
      host.assistants > phone.assistants ||
      host.assistantChars > Math.floor(phone.assistantChars * 1.1) ||
      (!phoneHasAssistant && host.assistants > 0));

  if (hostRicher) return { ...thread, messages: carryUserMedia(hosted!, stored) };
  if (stored && phoneHasAssistant) return { ...thread, messages: stored };
  if (hosted && hosted.length > 0) return { ...thread, messages: carryUserMedia(hosted, stored) };
  if (stored && stored.length > 0) return { ...thread, messages: stored };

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

function upsertCachedThread(thread: Thread) {
  const slot = threadListCache();
  const key = slot.key || requireWorkspace();
  const next = [
    { ...thread, messages: [] as TranscriptMessage[] },
    ...slot.value.filter((item) => item.id !== thread.id),
  ].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  slot.key = key;
  slot.value = next;
  slot.hasValue = true;
  slot.at = Date.now();
  slot.generation += 1;
  slot.inflight = null;
  writeThreadListSnapshot(key, next);
}

export async function touchThread(id: string, title = "Новий тред") {
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return;
  if ((await readDeleted()).includes(id)) return;
  const threads = await readPhoneThreads();
  const existing = threads.find((thread) => thread.id === id);
  if (existing) {
    upsertCachedThread(existing);
    return existing;
  }
  const row: Thread = {
    id,
    title: title.trim() || "Новий тред",
    updatedAt: new Date().toISOString(),
    prompts: [],
    messages: [],
  };
  threads.unshift(row);
  const store = storeFile();
  await mkdir(path.dirname(store), { recursive: true });
  await writeFile(store, JSON.stringify(threads.slice(0, 80), null, 2));
  upsertCachedThread(row);
  await dbTouchThread(id, requireWorkspace(), row.title).catch(() => undefined);
  return row;
}

export async function renameThread(from: string, to: string) {
  if (!from || !to || from === to) return;
  if (!/^[0-9a-f-]{36}$/i.test(from) || !/^[0-9a-f-]{36}$/i.test(to)) return;
  if ((await readDeleted()).includes(to)) return;
  const threads = await readPhoneThreads();
  const source = threads.find((thread) => thread.id === from);
  const without = threads.filter((thread) => thread.id !== from && thread.id !== to);
  const row: Thread = source
    ? { ...source, id: to }
    : {
        id: to,
        title: "Новий тред",
        updatedAt: new Date().toISOString(),
        prompts: [],
        messages: [],
      };
  without.unshift(row);
  const store = storeFile();
  await mkdir(path.dirname(store), { recursive: true });
  await writeFile(store, JSON.stringify(without.slice(0, 80), null, 2));
  await renameMessages(from, to);
  const deleted = await readDeleted();
  if (deleted.includes(from)) {
    await writeFile(
      tombstoneFile(),
      JSON.stringify(deleted.filter((id) => id !== from).slice(-200), null, 2),
    );
  }
  const slot = threadListCache();
  slot.value = slot.value
    .filter((thread) => thread.id !== from)
    .map((thread) => (thread.id === to ? { ...row, messages: [] } : thread));
  if (!slot.value.some((thread) => thread.id === to)) {
    slot.value = [{ ...row, messages: [] }, ...slot.value];
  }
  slot.hasValue = true;
  slot.at = Date.now();
  slot.generation += 1;
  slot.inflight = null;
  if (slot.key) writeThreadListSnapshot(slot.key, slot.value);
}

export async function truncateThreadHistory(id: string, keepUserTurns: number, keepMessages: number) {
  if (!id) return;
  if ((await readDeleted()).includes(id)) return;
  const threads = await readPhoneThreads();
  const found = threads.find((thread) => thread.id === id);
  if (!found) return;
  const keep = Math.max(0, keepUserTurns);
  found.prompts = found.prompts.slice(0, keep);
  found.conversationCut = { keepMessages: Math.max(0, keepMessages), at: Date.now() };
  found.updatedAt = new Date().toISOString();
  const store = storeFile();
  await mkdir(path.dirname(store), { recursive: true });
  await writeFile(store, JSON.stringify(threads.slice(0, 80), null, 2));
  upsertCachedThread(found);
  await truncateMessages(id, keepMessages);
}

export async function rememberThread(id: string, prompt: string) {
  if (!id || !prompt.trim()) return;
  if ((await readDeleted()).includes(id)) return;
  const threads = await readPhoneThreads();
  const now = new Date().toISOString();
  const found = threads.find((thread) => thread.id === id);
  let row: Thread;
  if (found) {
    found.prompts.push(prompt.trim());
    found.updatedAt = now;
    if (!found.title || found.title === "Новий тред") found.title = titleFrom(prompt);
    row = found;
  } else {
    row = {
      id,
      title: titleFrom(prompt),
      updatedAt: now,
      prompts: [prompt.trim()],
      messages: [],
    };
    threads.unshift(row);
  }
  const store = storeFile();
  await mkdir(path.dirname(store), { recursive: true });
  await writeFile(store, JSON.stringify(threads.slice(0, 80), null, 2));
  upsertCachedThread(row);
  try {
    await dbTouchThread(id, requireWorkspace(), row.title);
  } catch {
    // DB optional
  }
}

export async function promptsFor(id: string) {
  const thread = await getThread(id);
  return thread?.prompts ?? [];
}

function pidAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** True only when Cursor TUI still holds this session with a live process. */
async function openInTui(id: string) {
  try {
    const rows = JSON.parse(await readFile(ACTIVE, "utf8")) as unknown;
    if (!Array.isArray(rows)) return false;
    return rows.some((item) => {
      if (!item || typeof item !== "object") return false;
      const row = item as { session_id?: unknown; pid?: unknown };
      return row.session_id === id && typeof row.pid === "number" && pidAlive(row.pid);
    });
  } catch {
    return false;
  }
}

export async function deleteThread(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Невідомий тред");
  if (await openInTui(id)) {
    throw new Error("Цей тред зараз відкритий у TUI. Закрий його там, тоді видалиш.");
  }
  const deleted = await readDeleted();
  if (!deleted.includes(id)) deleted.push(id);
  const tombstone = tombstoneFile();
  await mkdir(path.dirname(tombstone), { recursive: true });
  await writeFile(tombstone, JSON.stringify(deleted.slice(-200), null, 2));
  const phone = (await readPhoneThreads()).filter((thread) => thread.id !== id);
  await mkdir(path.dirname(storeFile()), { recursive: true });
  await writeFile(storeFile(), JSON.stringify(phone, null, 2));
  invalidateThreadList(id);
  await rm(path.join(HOST, id), { recursive: true, force: true });
  await removeMessages(id);
  await dbSoftDeleteThread(id).catch(() => undefined);
}
