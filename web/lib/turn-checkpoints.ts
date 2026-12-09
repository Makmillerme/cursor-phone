import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { checkpointsRoot, requireWorkspace } from "@/lib/runtime-config";
import { invalidateDirCache } from "@/lib/workspace";

const MAX_BYTES = 2_000_000;
const TURN_RE = /^[A-Za-z0-9_-]{8,80}$/;

export type CheckpointPath = {
  relative: string;
  missing: boolean;
  skipped?: boolean;
};

export type CheckpointManifest = {
  threadId: string;
  turnId: string;
  createdAt: string;
  paths: CheckpointPath[];
};

function safeTurn(id: string) {
  const value = id.trim();
  if (!TURN_RE.test(value)) throw new Error("Некоректний turnId");
  return value;
}

function safeThread(id: string) {
  const value = id.trim();
  if (!TURN_RE.test(value)) throw new Error("Некоректний threadId");
  return value;
}

function turnDir(threadId: string, turnId: string) {
  return path.join(checkpointsRoot(), safeThread(threadId), safeTurn(turnId));
}

function manifestPath(threadId: string, turnId: string) {
  return path.join(turnDir(threadId, turnId), "manifest.json");
}

function blobPath(threadId: string, turnId: string, relative: string) {
  const encoded = relative.split("/").map(encodeURIComponent).join("__");
  return path.join(turnDir(threadId, turnId), "files", `${encoded}.bin`);
}

export function toWorkspaceRelative(input: string) {
  const cleaned = input.trim().replace(/^file:\/\//i, "").replace(/\\/g, "/");
  if (!cleaned) return null;
  try {
    const root = requireWorkspace().replace(/\\/g, "/").replace(/\/+$/, "");
    let candidate = cleaned;
    if (/^\/[A-Za-z]:/.test(candidate)) candidate = candidate.slice(1);
    const lowerRoot = root.toLowerCase();
    const lowerPath = candidate.toLowerCase();
    if (lowerPath === lowerRoot) return "";
    if (lowerPath.startsWith(`${lowerRoot}/`)) {
      return candidate.slice(root.length + 1);
    }
    if (!path.isAbsolute(candidate) && !/^[A-Za-z]:\//.test(candidate)) {
      return candidate.replace(/^\/+/, "");
    }
  } catch {
    return null;
  }
  return null;
}

async function readManifest(threadId: string, turnId: string) {
  try {
    const text = await readFile(manifestPath(threadId, turnId), "utf8");
    return JSON.parse(text) as CheckpointManifest;
  } catch {
    return null;
  }
}

async function writeManifest(manifest: CheckpointManifest) {
  const dir = turnDir(manifest.threadId, manifest.turnId);
  await mkdir(dir, { recursive: true });
  await writeFile(manifestPath(manifest.threadId, manifest.turnId), JSON.stringify(manifest, null, 2), "utf8");
}

export async function snapshotTurnPaths(threadId: string, turnId: string, rawPaths: string[]) {
  const tid = safeThread(threadId);
  const turn = safeTurn(turnId);
  const root = requireWorkspace();
  let manifest =
    (await readManifest(tid, turn)) ??
    ({
      threadId: tid,
      turnId: turn,
      createdAt: new Date().toISOString(),
      paths: [],
    } satisfies CheckpointManifest);

  const known = new Set(manifest.paths.map((item) => item.relative));
  let changed = false;

  for (const raw of rawPaths) {
    const relative = toWorkspaceRelative(raw);
    if (!relative || known.has(relative)) continue;
    known.add(relative);
    const absolute = path.resolve(root, relative);
    const relCheck = path.relative(root, absolute);
    if (relCheck.startsWith("..") || path.isAbsolute(relCheck)) continue;

    try {
      const info = await stat(/*turbopackIgnore: true*/ absolute);
      if (!info.isFile() || info.size > MAX_BYTES) {
        manifest.paths.push({ relative, missing: false, skipped: true });
        changed = true;
        continue;
      }
      const bytes = await readFile(/*turbopackIgnore: true*/ absolute);
      const target = blobPath(tid, turn, relative);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, bytes);
      manifest.paths.push({ relative, missing: false });
      changed = true;
    } catch {
      manifest.paths.push({ relative, missing: true });
      changed = true;
    }
  }

  if (changed) await writeManifest(manifest);
  return manifest;
}

export async function restoreTurn(threadId: string, turnId: string) {
  const tid = safeThread(threadId);
  const turn = safeTurn(turnId);
  const manifest = await readManifest(tid, turn);
  if (!manifest) throw new Error("Немає checkpoint для цього кроку");
  const root = requireWorkspace();
  const restored: string[] = [];

  for (const item of manifest.paths) {
    if (item.skipped) continue;
    const absolute = path.resolve(root, item.relative);
    const relCheck = path.relative(root, absolute);
    if (relCheck.startsWith("..") || path.isAbsolute(relCheck)) continue;

    if (item.missing) {
      await rm(absolute, { force: true });
      restored.push(item.relative);
      continue;
    }

    const source = blobPath(tid, turn, item.relative);
    const bytes = await readFile(source);
    await mkdir(path.dirname(absolute), { recursive: true });
    const tmp = `${absolute}.__restore__`;
    await writeFile(tmp, bytes);
    await rename(tmp, absolute);
    restored.push(item.relative);
  }

  invalidateDirCache();
  return { restored, manifest };
}

export async function listThreadCheckpoints(threadId: string) {
  const tid = safeThread(threadId);
  const root = path.join(checkpointsRoot(), tid);
  let names: string[] = [];
  try {
    const { readdir } = await import("node:fs/promises");
    names = await readdir(root);
  } catch {
    return [] as CheckpointManifest[];
  }
  const rows: CheckpointManifest[] = [];
  for (const name of names) {
    const manifest = await readManifest(tid, name);
    if (manifest && manifest.paths.some((item) => !item.skipped)) rows.push(manifest);
  }
  rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return rows;
}
