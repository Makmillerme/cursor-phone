import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import type { TranscriptMessage } from "@/lib/chat-record";
import { prisma } from "@/lib/db";
import { stateDir } from "@/lib/runtime-config";
import { workspacePathAliases } from "@/lib/workspace-roots";

type ThreadSummary = {
  id: string;
  title: string;
  updatedAt: string;
  prompts: string[];
  messages: TranscriptMessage[];
  modeId?: string;
  config?: Record<string, string>;
  hasMoreOlder?: boolean;
};

const META_IMPORTED = "jsonl_import_v1";

function prefsKey(kind: "lastThread" | "lastMode" | "lastModel", workspaceId: string) {
  return `prefs:${kind}:${workspaceId}`;
}

function parseConfigJson(raw: string | null | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

export async function dbGetMeta(key: string) {
  const row = await prisma.meta.findUnique({ where: { key } });
  return row?.value ?? "";
}

export async function dbSetMeta(key: string, value: string) {
  await prisma.meta.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
}

export type WorkspacePrefs = {
  lastThreadId: string;
  lastModeId: string;
  lastModel: { model?: string; reasoning_effort?: string; fast?: string };
};

export async function dbReadWorkspacePrefs(workspacePath: string): Promise<WorkspacePrefs> {
  const workspace = await ensureWorkspaceRow(workspacePath);
  const [lastThreadId, lastModeId, lastModelRaw] = await Promise.all([
    dbGetMeta(prefsKey("lastThread", workspace.id)),
    dbGetMeta(prefsKey("lastMode", workspace.id)),
    dbGetMeta(prefsKey("lastModel", workspace.id)),
  ]);
  let lastModel: WorkspacePrefs["lastModel"] = {};
  try {
    const parsed = JSON.parse(lastModelRaw || "{}") as WorkspacePrefs["lastModel"];
    lastModel = {
      model: typeof parsed.model === "string" ? parsed.model : undefined,
      reasoning_effort: typeof parsed.reasoning_effort === "string" ? parsed.reasoning_effort : undefined,
      fast: typeof parsed.fast === "string" ? parsed.fast : undefined,
    };
  } catch {
    lastModel = {};
  }
  return { lastThreadId, lastModeId, lastModel };
}

export async function dbWriteWorkspacePrefs(
  workspacePath: string,
  patch: Partial<{
    lastThreadId: string;
    lastModeId: string;
    lastModel: { model?: string; reasoning_effort?: string; fast?: string };
  }>,
) {
  const workspace = await ensureWorkspaceRow(workspacePath);
  const ops: Promise<unknown>[] = [];
  if (typeof patch.lastThreadId === "string") {
    ops.push(dbSetMeta(prefsKey("lastThread", workspace.id), patch.lastThreadId));
  }
  if (typeof patch.lastModeId === "string") {
    ops.push(dbSetMeta(prefsKey("lastMode", workspace.id), patch.lastModeId));
  }
  if (patch.lastModel && typeof patch.lastModel === "object") {
    ops.push(dbSetMeta(prefsKey("lastModel", workspace.id), JSON.stringify(patch.lastModel)));
  }
  if (ops.length) await Promise.all(ops);
}

function normPath(value: string) {
  return path.resolve(value).replace(/\\/g, "/").replace(/\/+$/, "");
}

function decodeWorkspaceKey(key: string) {
  try {
    return decodeURIComponent(key);
  } catch {
    return key;
  }
}

export async function ensureWorkspaceRow(workspacePath: string) {
  const primary = normPath(workspacePath);
  const preferred =
    primary.toLowerCase().endsWith("/cursormobile") && !primary.toLowerCase().includes("/project/")
      ? primary
      : normPath(
          workspacePathAliases(primary).find((alias) => {
            const n = normPath(alias);
            return n.toLowerCase().endsWith("/cursormobile") && !n.toLowerCase().includes("/project/");
          }) || primary,
        );
  const aliases = new Set(
    [...workspacePathAliases(primary), ...workspacePathAliases(preferred), primary, preferred].map(normPath),
  );
  const aliasList = [...aliases];
  const lowered = aliasList.map((value) => value.toLowerCase());

  const candidates = await prisma.workspace.findMany();
  const matches = candidates.filter((row) => {
    const rowAliases = [row.path, ...((() => {
      try {
        return JSON.parse(row.aliases || "[]") as string[];
      } catch {
        return [] as string[];
      }
    })())].map((value) => normPath(value).toLowerCase());
    return rowAliases.some((value) => lowered.includes(value));
  });

  let workspace = matches.find((row) => normPath(row.path).toLowerCase() === preferred.toLowerCase()) || matches[0];

  if (!workspace) {
    return prisma.workspace.create({
      data: {
        path: preferred,
        aliases: JSON.stringify(aliasList.filter((value) => value.toLowerCase() !== preferred.toLowerCase())),
      },
    });
  }

  // Merge duplicate workspace rows (path flips) into the preferred one.
  if (matches.length > 1) {
    const keep = workspace;
    for (const extra of matches) {
      if (extra.id === keep.id) continue;
      await prisma.thread.updateMany({ where: { workspaceId: extra.id }, data: { workspaceId: keep.id } });
      await prisma.draft.updateMany({ where: { workspaceId: extra.id }, data: { workspaceId: keep.id } });
      await prisma.workspace.delete({ where: { id: extra.id } }).catch(() => undefined);
    }
    workspace = keep;
  }

  const current = new Set<string>([
    ...(() => {
      try {
        return JSON.parse(workspace.aliases || "[]") as string[];
      } catch {
        return [] as string[];
      }
    })(),
    ...aliasList,
    workspace.path,
  ].map(normPath));
  current.delete(preferred);
  return prisma.workspace.update({
    where: { id: workspace.id },
    data: {
      path: preferred,
      aliases: JSON.stringify([...current]),
      updatedAt: new Date(),
    },
  });
}

export async function dbReadDraft(workspacePath: string, threadId: string) {
  if (!threadId) return "";
  await ensureWorkspaceRow(workspacePath);
  const row = await prisma.draft.findUnique({ where: { threadId } });
  return row?.text || "";
}

export async function dbWriteDraft(workspacePath: string, threadId: string, text: string) {
  if (!threadId) return;
  const workspace = await ensureWorkspaceRow(workspacePath);
  if (!text.trim()) {
    await prisma.draft.deleteMany({ where: { threadId } });
    return;
  }
  await prisma.thread.upsert({
    where: { id: threadId },
    create: {
      id: threadId,
      workspaceId: workspace.id,
      title: "Новий тред",
      updatedAt: new Date(),
    },
    update: { workspaceId: workspace.id, deletedAt: null },
  });
  await prisma.draft.upsert({
    where: { threadId },
    create: { threadId, workspaceId: workspace.id, text },
    update: { text, workspaceId: workspace.id },
  });
}

export async function dbGetThread(
  workspacePath: string,
  threadId: string,
  options?: { tail?: number | null },
): Promise<ThreadSummary | null> {
  await ensureJsonlImported();
  const workspace = await ensureWorkspaceRow(workspacePath);
  const row = await prisma.thread.findFirst({
    where: { id: threadId, workspaceId: workspace.id, deletedAt: null },
  });
  if (!row) return null;
  const page = await dbGetMessages(threadId, { tail: options?.tail ?? null });
  const prompts = (page?.messages ?? [])
    .filter((message) => message.role === "user")
    .map((message) => message.text);
  // If tail omitted some older user turns, still expose prompts from full user scan when needed.
  let fullPrompts = prompts;
  if (page?.hasMoreOlder) {
    const users = await prisma.message.findMany({
      where: { threadId, role: "user" },
      orderBy: { seq: "asc" },
      select: { text: true },
    });
    fullPrompts = users.map((message) => message.text);
  }
  return {
    id: row.id,
    title: row.title,
    updatedAt: row.updatedAt.toISOString(),
    prompts: fullPrompts,
    messages: page?.messages ?? [],
    modeId: row.modeId || "agent",
    config: parseConfigJson(row.config),
    ...(page?.hasMoreOlder ? { hasMoreOlder: true } : {}),
  } as ThreadSummary & { hasMoreOlder?: boolean };
}

function payloadOf(message: TranscriptMessage) {
  if (message.role === "user") {
    return JSON.stringify({
      id: message.id,
      images: message.images ?? [],
      files: message.files ?? [],
      startedAt: message.startedAt,
    });
  }
  return JSON.stringify({
    thought: message.thought ?? "",
    steps: message.steps ?? [],
    // Always persist parts (even []) so hydrate keeps shell/tool chronology.
    parts: Array.isArray(message.parts) ? message.parts : [],
    turnId: message.turnId,
    startedAt: message.startedAt,
    endedAt: message.endedAt,
  });
}

function messageFromRow(row: {
  role: string;
  text: string;
  payload: string;
}): TranscriptMessage {
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(row.payload || "{}") as Record<string, unknown>;
  } catch {
    payload = {};
  }
  if (row.role === "user") {
    return {
      role: "user",
      text: row.text,
      ...(typeof payload.id === "string" && payload.id ? { id: payload.id } : {}),
      images: Array.isArray(payload.images) ? (payload.images as string[]) : [],
      files: Array.isArray(payload.files) ? (payload.files as string[]) : [],
      ...(typeof payload.startedAt === "number" ? { startedAt: payload.startedAt } : {}),
    };
  }
  return {
    role: "assistant",
    text: row.text,
    thought: typeof payload.thought === "string" ? payload.thought : "",
    steps: Array.isArray(payload.steps) ? (payload.steps as never[]) : [],
    parts: Array.isArray(payload.parts) ? (payload.parts as never[]) : [],
    ...(typeof payload.turnId === "string" ? { turnId: payload.turnId } : {}),
    ...(typeof payload.startedAt === "number" ? { startedAt: payload.startedAt } : {}),
    ...(typeof payload.endedAt === "number" ? { endedAt: payload.endedAt } : {}),
  };
}

export async function dbListThreads(workspacePath: string): Promise<ThreadSummary[] | null> {
  await ensureJsonlImported();
  const workspace = await ensureWorkspaceRow(workspacePath);
  const rows = await prisma.thread.findMany({
    where: { workspaceId: workspace.id, deletedAt: null },
    orderBy: { updatedAt: "desc" },
    include: {
      messages: {
        where: { role: "user" },
        orderBy: { seq: "asc" },
        select: { text: true },
      },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    updatedAt: row.updatedAt.toISOString(),
    prompts: row.messages.map((message) => message.text),
    messages: [],
    modeId: row.modeId || "agent",
    config: parseConfigJson(row.config),
  }));
}

export async function dbGetMessages(
  threadId: string,
  options?: { tail?: number | null },
): Promise<{ messages: TranscriptMessage[]; hasMoreOlder: boolean; total: number } | null> {
  await ensureJsonlImported();
  const total = await prisma.message.count({ where: { threadId } });
  if (total === 0) return null;
  const tail = options?.tail;
  const take = tail != null && tail > 0 ? Math.min(total, Math.floor(tail)) : total;
  const skip = total - take;
  const rows = await prisma.message.findMany({
    where: { threadId },
    orderBy: { seq: "asc" },
    skip,
    take,
  });
  return {
    messages: rows.map(messageFromRow),
    hasMoreOlder: skip > 0,
    total,
  };
}

export async function dbAppendMessages(threadId: string, workspacePath: string, messages: TranscriptMessage[]) {
  if (messages.length === 0) return;
  const workspace = await ensureWorkspaceRow(workspacePath);
  await prisma.thread.upsert({
    where: { id: threadId },
    create: {
      id: threadId,
      workspaceId: workspace.id,
      title: "Новий тред",
      updatedAt: new Date(),
    },
    update: {
      workspaceId: workspace.id,
      updatedAt: new Date(),
      deletedAt: null,
    },
  });
  const last = await prisma.message.findFirst({
    where: { threadId },
    orderBy: { seq: "desc" },
    select: { seq: true },
  });
  let seq = (last?.seq ?? -1) + 1;
  await prisma.$transaction(
    messages.map((message) =>
      prisma.message.create({
        data: {
          threadId,
          seq: seq++,
          role: message.role,
          text: message.text,
          payload: payloadOf(message),
        },
      }),
    ),
  );
}

export async function dbReplaceMessages(threadId: string, workspacePath: string, messages: TranscriptMessage[]) {
  const workspace = await ensureWorkspaceRow(workspacePath);
  await prisma.$transaction([
    prisma.message.deleteMany({ where: { threadId } }),
    prisma.thread.upsert({
      where: { id: threadId },
      create: {
        id: threadId,
        workspaceId: workspace.id,
        title: "Новий тред",
        updatedAt: new Date(),
      },
      update: {
        workspaceId: workspace.id,
        updatedAt: new Date(),
        deletedAt: null,
      },
    }),
    ...messages.map((message, seq) =>
      prisma.message.create({
        data: {
          threadId,
          seq,
          role: message.role,
          text: message.text,
          payload: payloadOf(message),
        },
      }),
    ),
  ]);
}

export async function dbTouchThread(
  threadId: string,
  workspacePath: string,
  options?: string | { title?: string; modeId?: string; config?: Record<string, string> },
) {
  const workspace = await ensureWorkspaceRow(workspacePath);
  const opts = typeof options === "string" ? { title: options } : options ?? {};
  const title = opts.title?.trim();
  const modeId = opts.modeId?.trim();
  const configJson =
    opts.config && typeof opts.config === "object" ? JSON.stringify(opts.config) : undefined;
  await prisma.thread.upsert({
    where: { id: threadId },
    create: {
      id: threadId,
      workspaceId: workspace.id,
      title: title || "Новий тред",
      ...(modeId ? { modeId } : {}),
      ...(configJson ? { config: configJson } : {}),
      updatedAt: new Date(),
    },
    update: {
      ...(title ? { title } : {}),
      ...(modeId ? { modeId } : {}),
      ...(configJson ? { config: configJson } : {}),
      updatedAt: new Date(),
      deletedAt: null,
      workspaceId: workspace.id,
    },
  });
}

export async function dbSoftDeleteThread(threadId: string) {
  await prisma.thread.updateMany({
    where: { id: threadId },
    data: { deletedAt: new Date() },
  });
  await prisma.draft.deleteMany({ where: { threadId } });
}

export async function dbClearMessages(threadId: string) {
  await prisma.message.deleteMany({ where: { threadId } });
}

async function importWorkspaceDir(dirName: string) {
  const root = path.join(stateDir(), "workspaces", dirName);
  const workspacePath = decodeWorkspaceKey(dirName);
  if (!workspacePath || workspacePath === "no-workspace") return;
  const workspace = await ensureWorkspaceRow(workspacePath);

  let threads: Array<{ id: string; title?: string; updatedAt?: string; prompts?: string[] }> = [];
  try {
    threads = JSON.parse(await readFile(path.join(root, "threads.json"), "utf8")) as typeof threads;
  } catch {
    threads = [];
  }

  let deleted: string[] = [];
  try {
    deleted = JSON.parse(await readFile(path.join(root, "deleted-threads.json"), "utf8")) as string[];
  } catch {
    deleted = [];
  }
  const deletedSet = new Set(deleted);

  const transcriptsDir = path.join(root, "transcripts");
  let files: string[] = [];
  try {
    files = (await readdir(transcriptsDir)).filter((name) => name.endsWith(".jsonl"));
  } catch {
    files = [];
  }

  const byId = new Map(threads.map((thread) => [thread.id, thread]));
  for (const file of files) {
    const id = file.replace(/\.jsonl$/, "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) continue;
    const summary = byId.get(id);
    const raw = await readFile(path.join(transcriptsDir, file), "utf8");
    const messages: TranscriptMessage[] = [];
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      try {
        messages.push(JSON.parse(line) as TranscriptMessage);
      } catch {
        continue;
      }
    }
    await dbReplaceMessages(id, workspacePath, messages);
    await prisma.thread.update({
      where: { id },
      data: {
        title: summary?.title || "Новий тред",
        updatedAt: summary?.updatedAt ? new Date(summary.updatedAt) : new Date(),
        deletedAt: deletedSet.has(id) ? new Date() : null,
        workspaceId: workspace.id,
      },
    });
  }

  for (const thread of threads) {
    if (!/^[0-9a-f-]{36}$/i.test(thread.id)) continue;
    const count = await prisma.message.count({ where: { threadId: thread.id } });
    if (count > 0) continue;
    const prompts = thread.prompts ?? [];
    const messages: TranscriptMessage[] = prompts.map((text) => ({ role: "user", text }));
    await dbReplaceMessages(thread.id, workspacePath, messages);
    await prisma.thread.update({
      where: { id: thread.id },
      data: {
        title: thread.title || "Новий тред",
        updatedAt: thread.updatedAt ? new Date(thread.updatedAt) : new Date(),
        deletedAt: deletedSet.has(thread.id) ? new Date() : null,
      },
    });
  }
}

let importInflight: Promise<void> | null = null;

export async function ensureJsonlImported() {
  if (importInflight) return importInflight;
  importInflight = (async () => {
    const marker = await prisma.meta.findUnique({ where: { key: META_IMPORTED } });
    if (marker?.value === "done") return;
    const root = path.join(stateDir(), "workspaces");
    let dirs: string[] = [];
    try {
      dirs = await readdir(root);
    } catch {
      dirs = [];
    }
    for (const dir of dirs) {
      await importWorkspaceDir(dir).catch(() => undefined);
    }
    // also orphan bucket as synthetic workspace
    const orphan = path.join(stateDir(), "no-workspace", "transcripts");
    try {
      const files = (await readdir(orphan)).filter((name) => name.endsWith(".jsonl"));
      for (const file of files) {
        const id = file.replace(/\.jsonl$/, "");
        const existing = await prisma.message.count({ where: { threadId: id } });
        if (existing > 0) continue;
        const raw = await readFile(path.join(orphan, file), "utf8");
        const messages: TranscriptMessage[] = [];
        for (const line of raw.split("\n")) {
          if (!line.trim()) continue;
          try {
            messages.push(JSON.parse(line) as TranscriptMessage);
          } catch {
            continue;
          }
        }
        if (messages.length === 0) continue;
        // attach to whatever workspace currently active if possible via phoneThreadsFile path
        const fallback = normPath("/root/cursormobile");
        await dbReplaceMessages(id, fallback, messages);
      }
    } catch {
      // no orphan dir
    }
    await prisma.meta.upsert({
      where: { key: META_IMPORTED },
      create: { key: META_IMPORTED, value: "done" },
      update: { value: "done" },
    });
  })().finally(() => {
    importInflight = null;
  });
  return importInflight;
}

export function chatDbFingerprint(messages: TranscriptMessage[]) {
  return createHash("sha1").update(JSON.stringify(messages)).digest("hex");
}
