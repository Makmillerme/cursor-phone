import { mkdir, readdir, readFile, realpath, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { imageMime, isImagePath } from "@/lib/file-kinds";
import { listRemoteDirectory, mutateRemote, readRemoteFile, readRemoteMedia, writeRemoteTextAbsolute } from "@/lib/remote-fs";
import { resolveAllowedPlanPath } from "@/lib/plan-files";
import { requireWorkspace } from "@/lib/runtime-config";
import { getWorkspaceTarget, requireWorkspaceTarget } from "@/lib/workspace-target";

const SKIP = new Set(["node_modules", ".next"]);

type DirListing = {
  path: string;
  parent: string | null;
  items: { name: string; kind: "dir" | "file" }[];
  absolute: string;
  name: string;
  workspace: string;
};

const dirGlobal = globalThis as unknown as {
  cursorPhoneDirCache?: Map<string, { at: number; value: DirListing }>;
  cursorPhoneDirInflight?: Map<string, Promise<DirListing>>;
  cursorPhoneDirEpoch?: Map<string, number>;
};

function dirCache() {
  if (!dirGlobal.cursorPhoneDirCache) dirGlobal.cursorPhoneDirCache = new Map();
  return dirGlobal.cursorPhoneDirCache;
}

function dirInflight() {
  if (!dirGlobal.cursorPhoneDirInflight) dirGlobal.cursorPhoneDirInflight = new Map();
  return dirGlobal.cursorPhoneDirInflight;
}

function dirEpoch() {
  if (!dirGlobal.cursorPhoneDirEpoch) dirGlobal.cursorPhoneDirEpoch = new Map();
  return dirGlobal.cursorPhoneDirEpoch;
}

export function invalidateDirCache() {
  dirCache().clear();
  dirInflight().clear();
  for (const key of dirEpoch().keys()) {
    dirEpoch().set(key, (dirEpoch().get(key) ?? 0) + 1);
  }
}

export async function resolveWorkspace(input: string) {
  const target = requireWorkspaceTarget();
  if (target.kind === "ssh") {
    const cleaned = input.replaceAll("\0", "").replaceAll("\\", "/").replace(/^\/+/, "");
    const absolute = cleaned ? path.posix.resolve(target.cwd, cleaned) : target.cwd;
    const root = target.cwd.replace(/\/+$/, "") || "/";
    if (absolute !== root && !absolute.startsWith(`${root}/`)) {
      throw new Error("Поза робочою директорією");
    }
    const relative = absolute === root ? "" : absolute.slice(root.length).replace(/^\//, "");
    return { absolute, relative };
  }

  const cleaned = input.replaceAll("\0", "").replaceAll("\\", "/");
  const planHit = resolveAllowedPlanPath(cleaned);
  if (planHit) {
    const real = await realpath(planHit.absolute).catch(() => planHit.absolute);
    return { absolute: real, relative: planHit.openPath };
  }

  const root = requireWorkspace();
  const absolute = path.resolve(root, cleaned.replace(/^\/+/, ""));
  const relative = path.relative(root, absolute);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Поза робочою директорією");
  }
  const real = await realpath(absolute);
  const realRelative = path.relative(root, real);
  if (realRelative.startsWith("..") || path.isAbsolute(realRelative)) {
    throw new Error("Поза робочою директорією");
  }
  return { absolute: real, relative: realRelative === "" ? "" : realRelative.replaceAll("\\", "/") };
}

async function listDirectoryUncached(relativePath: string): Promise<DirListing> {
  const target = getWorkspaceTarget();
  if (!target) throw new Error("Не обрано робочу директорію");
  if (target.kind === "ssh") {
    return listRemoteDirectory(target, relativePath);
  }

  const root = target.path;
  const resolved = await resolveWorkspace(relativePath);
  const info = await stat(resolved.absolute);
  if (!info.isDirectory()) {
    throw new Error("Це не директорія");
  }
  const entries = await readdir(resolved.absolute, { withFileTypes: true });
  const items = entries
    .filter((entry) => !SKIP.has(entry.name))
    .map((entry) => ({
      name: entry.name,
      kind: entry.isDirectory() ? ("dir" as const) : ("file" as const),
    }))
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  const parent = resolved.relative.includes("/")
    ? path.posix.dirname(resolved.relative)
    : resolved.relative
      ? ""
      : null;
  const name = resolved.relative ? path.posix.basename(resolved.relative) : path.basename(root);
  return {
    path: resolved.relative,
    parent,
    items,
    absolute: resolved.absolute,
    name,
    workspace: root,
  };
}

export async function listDirectory(relativePath: string, opts?: { force?: boolean }) {
  const target = getWorkspaceTarget();
  if (!target) throw new Error("Не обрано робочу директорію");
  const key = `${target.kind}:${relativePath}`;
  const cache = dirCache();
  const pending = dirInflight();
  const epochs = dirEpoch();
  const force = Boolean(opts?.force);
  if (force) {
    cache.delete(key);
    epochs.set(key, (epochs.get(key) ?? 0) + 1);
  }

  const hit = cache.get(key);
  const ttl = target.kind === "ssh" ? 2_000 : 1_500;
  if (!force && hit && Date.now() - hit.at < ttl) return hit.value;

  if (!force) {
    const existing = pending.get(key);
    if (existing) return existing;
  }

  const epoch = epochs.get(key) ?? 0;
  const run = listDirectoryUncached(relativePath)
    .then((value) => {
      if ((epochs.get(key) ?? 0) === epoch) {
        cache.set(key, { at: Date.now(), value });
      }
      return value;
    })
    .finally(() => {
      if (pending.get(key) === run) pending.delete(key);
    });
  pending.set(key, run);
  return run;
}

export async function readWorkspaceFile(relativePath: string, options?: { forEdit?: boolean }) {
  const target = getWorkspaceTarget();
  if (!target) throw new Error("Не обрано робочу директорію");
  if (target.kind === "ssh") {
    return readRemoteFile(target, relativePath, options);
  }

  const resolved = await resolveWorkspace(relativePath);
  const info = await stat(resolved.absolute);
  if (!info.isFile()) throw new Error("Це не файл");
  const maxBytes = options?.forEdit ? 400_000 : 200_000;
  if (info.size > maxBytes) {
    return {
      path: resolved.relative,
      absolute: resolved.absolute,
      text: options?.forEdit ? "" : "Файл завеликий для перегляду.",
      truncated: true,
      binary: false,
    };
  }
  const raw = await readFile(resolved.absolute);
  if (raw.includes(0)) {
    return {
      path: resolved.relative,
      absolute: resolved.absolute,
      text: options?.forEdit ? "" : "Двійковий файл.",
      truncated: false,
      binary: true,
    };
  }
  const text = raw.toString("utf8");
  if (options?.forEdit) {
    return {
      path: resolved.relative,
      absolute: resolved.absolute,
      text,
      truncated: false,
      binary: false,
    };
  }
  const limit = 24_000;
  return {
    path: resolved.relative,
    absolute: resolved.absolute,
    text: text.length > limit ? `${text.slice(0, limit)}\n…` : text,
    truncated: text.length > limit,
    binary: false,
  };
}

const MEDIA_MAX = 8_000_000;

export async function readWorkspaceMedia(relativePath: string) {
  if (!isImagePath(relativePath)) throw new Error("Не зображення");
  const target = getWorkspaceTarget();
  if (!target) throw new Error("Не обрано робочу директорію");
  if (target.kind === "ssh") {
    const remote = await readRemoteMedia(target, relativePath, MEDIA_MAX);
    return {
      path: remote.path,
      absolute: remote.absolute,
      mime: imageMime(relativePath),
      bytes: remote.bytes,
    };
  }
  const resolved = await resolveWorkspace(relativePath);
  const info = await stat(resolved.absolute);
  if (!info.isFile()) throw new Error("Це не файл");
  if (info.size > MEDIA_MAX) throw new Error("Файл завеликий для перегляду");
  const bytes = await readFile(resolved.absolute);
  return {
    path: resolved.relative,
    absolute: resolved.absolute,
    mime: imageMime(relativePath),
    bytes,
  };
}

export async function writeWorkspaceFile(relativePath: string, content: string) {
  if (Buffer.byteLength(content, "utf8") > 400_000) {
    throw new Error("Файл завеликий");
  }
  const target = requireWorkspaceTarget();
  const resolved = await resolveWorkspace(relativePath);
  if (target.kind === "ssh") {
    await writeRemoteTextAbsolute(target, resolved.absolute, content);
    invalidateDirCache();
    return;
  }
  const info = await stat(resolved.absolute);
  if (!info.isFile()) throw new Error("Це не файл");
  await writeFile(resolved.absolute, content, "utf8");
  invalidateDirCache();
}

export type FileOp = "create-file" | "create-dir" | "rename";

function cleanName(name: string) {
  const value = name.trim();
  if (!value || value === "." || value === ".." || /[\\/\0:*?"<>|]/.test(value)) {
    throw new Error("Некоректна назва");
  }
  return value;
}

export async function mutateWorkspace(op: FileOp, relativePath: string, name: string) {
  const target = requireWorkspaceTarget();
  const clean = cleanName(name);
  const base = await resolveWorkspace(relativePath);
  if (target.kind === "ssh") {
    await mutateRemote(target, op, base.absolute, clean);
    invalidateDirCache();
    return;
  }
  if (op === "rename") {
    if (base.relative === "") throw new Error("Не можна перейменувати корінь");
    const next = path.join(path.dirname(base.absolute), clean);
    const root = requireWorkspace();
    const destRelative = path.relative(root, next);
    if (destRelative.startsWith("..") || path.isAbsolute(destRelative)) {
      throw new Error("Поза робочою директорією");
    }
    await rename(base.absolute, next);
    invalidateDirCache();
    return;
  }
  const info = await stat(base.absolute);
  if (!info.isDirectory()) throw new Error("Обери теку");
  const next = path.join(base.absolute, clean);
  if (op === "create-dir") await mkdir(next);
  else await writeFile(next, "", { flag: "wx" });
  invalidateDirCache();
}
