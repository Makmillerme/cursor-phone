import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

import { mobileStateDir } from "@/lib/mobile-env";
import {
  canonicalLocalWorkspacePath,
  linuxCursorMobileRoot,
  linuxProjectRoot,
  winCursorMobileRoot,
  winProjectRoot,
} from "@/lib/workspace-roots";

function stateDir() {
  return mobileStateDir();
}

export type LocalTarget = { kind: "local"; path: string };

export type SshTarget = {
  kind: "ssh";
  user: string;
  host: string;
  port: number;
  identity: string | null;
  cwd: string;
};

export type WorkspaceTarget = LocalTarget | SshTarget;

function activeWorkspaceFile() {
  return path.join(stateDir(), "active-workspace.json");
}

export function targetKey(target: WorkspaceTarget) {
  if (target.kind === "local") return target.path.replaceAll("\\", "/");
  return `ssh://${target.user}@${target.host}:${target.port}${target.cwd}`;
}

export function targetLabel(target: WorkspaceTarget) {
  if (target.kind === "local") return path.basename(target.path) || target.path;
  return `${target.user}@${target.host}:${target.cwd}`;
}

function readJsonFile(filePath: string): unknown {
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function mergeWorkspaceStateDir(fromDir: string, toDir: string) {
  mkdirSync(toDir, { recursive: true });
  const fromThreads = readJsonFile(path.join(fromDir, "threads.json"));
  const toThreads = readJsonFile(path.join(toDir, "threads.json"));
  if (Array.isArray(fromThreads)) {
    const map = new Map<string, Record<string, unknown>>();
    if (Array.isArray(toThreads)) {
      for (const row of toThreads) {
        if (row && typeof row === "object" && typeof (row as { id?: string }).id === "string") {
          map.set((row as { id: string }).id, row as Record<string, unknown>);
        }
      }
    }
    for (const row of fromThreads) {
      if (!row || typeof row !== "object" || typeof (row as { id?: string }).id !== "string") continue;
      const id = (row as { id: string }).id;
      const prev = map.get(id);
      if (!prev) {
        map.set(id, row as Record<string, unknown>);
        continue;
      }
      const prevUpdated = String(prev.updatedAt || "");
      const nextUpdated = String((row as { updatedAt?: string }).updatedAt || "");
      map.set(id, nextUpdated >= prevUpdated ? (row as Record<string, unknown>) : prev);
    }
    writeFileSync(path.join(toDir, "threads.json"), `${JSON.stringify([...map.values()], null, 2)}\n`, "utf8");
  }

  const fromDeleted = readJsonFile(path.join(fromDir, "deleted-threads.json"));
  const toDeleted = readJsonFile(path.join(toDir, "deleted-threads.json"));
  const deleted = new Set<string>();
  for (const list of [fromDeleted, toDeleted]) {
    if (!Array.isArray(list)) continue;
    for (const id of list) if (typeof id === "string") deleted.add(id);
  }
  if (deleted.size) {
    writeFileSync(path.join(toDir, "deleted-threads.json"), `${JSON.stringify([...deleted], null, 2)}\n`, "utf8");
  }

  const fromTranscripts = path.join(fromDir, "transcripts");
  const toTranscripts = path.join(toDir, "transcripts");
  if (existsSync(fromTranscripts)) {
    mkdirSync(toTranscripts, { recursive: true });
    for (const name of readdirSync(fromTranscripts)) {
      const dest = path.join(toTranscripts, name);
      if (existsSync(dest)) continue;
      try {
        copyFileSync(path.join(fromTranscripts, name), dest);
      } catch {
        /* ignore */
      }
    }
  }

  try {
    unlinkSync(path.join(toDir, "thread-list-cache.json"));
  } catch {
    /* ignore */
  }
}

function migrateWorkspaceStateDir(fromPath: string, toPath: string) {
  if (!fromPath || !toPath || fromPath === toPath) return;
  const from = path.join(stateDir(), "workspaces", encodeURIComponent(fromPath.replaceAll("\\", "/")));
  const to = path.join(stateDir(), "workspaces", encodeURIComponent(toPath.replaceAll("\\", "/")));
  if (!existsSync(from)) return;
  if (!existsSync(to)) {
    try {
      renameSync(from, to);
    } catch {
      /* best-effort */
    }
    return;
  }
  try {
    mergeWorkspaceStateDir(from, to);
  } catch {
    /* best-effort */
  }
}

/** Only fold the old nested Project/cursormobile store into top-level cursormobile. */
function legacyNestedCursorMobilePath() {
  return process.platform === "win32"
    ? path.join(winProjectRoot(), "cursormobile").replaceAll("\\", "/")
    : path.join(linuxProjectRoot(), "cursormobile").replaceAll("\\", "/");
}

function preferredCursorMobilePath() {
  return process.platform === "win32"
    ? winCursorMobileRoot().replaceAll("\\", "/")
    : linuxCursorMobileRoot().replaceAll("\\", "/");
}

function migrateLegacyCursorMobileStore(destKey: string) {
  const nested = legacyNestedCursorMobilePath();
  const preferred = preferredCursorMobilePath();
  if (destKey.replaceAll("\\", "/") !== preferred) return;
  migrateWorkspaceStateDir(nested, preferred);
}

export function getWorkspaceTarget(): WorkspaceTarget | null {
  try {
    const raw = readFileSync(activeWorkspaceFile(), "utf8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed.kind === "ssh") {
      const user = typeof parsed.user === "string" ? parsed.user.trim() : "";
      const host = typeof parsed.host === "string" ? parsed.host.trim() : "";
      const cwd = typeof parsed.cwd === "string" ? parsed.cwd.trim() : "";
      const port = typeof parsed.port === "number" && parsed.port > 0 ? parsed.port : 22;
      const identity =
        typeof parsed.identity === "string" && parsed.identity.trim() ? parsed.identity.trim() : null;
      if (!user || !host || !cwd) return null;
      return { kind: "ssh", user, host, port, identity, cwd };
    }
    if (typeof parsed.path === "string" && parsed.path.trim()) {
      const resolved = path.resolve(parsed.path.trim());
      if (!existsSync(resolved)) return null;
      const canonical = canonicalLocalWorkspacePath(resolved);
      if (canonical !== resolved) {
        migrateWorkspaceStateDir(resolved.replaceAll("\\", "/"), canonical.replaceAll("\\", "/"));
        try {
          writeFileSync(
            activeWorkspaceFile(),
            JSON.stringify({ kind: "local", path: canonical }, null, 2),
            "utf8",
          );
        } catch {
          /* ignore */
        }
      }
      migrateLegacyCursorMobileStore(canonical.replaceAll("\\", "/"));
      return { kind: "local", path: canonical };
    }
    return null;
  } catch {
    return null;
  }
}

export function setLocalWorkspace(dir: string) {
  const raw = path.resolve(dir);
  const resolved = canonicalLocalWorkspacePath(raw);
  const rawKey = raw.replaceAll("\\", "/");
  const resolvedKey = resolved.replaceAll("\\", "/");
  if (rawKey !== resolvedKey) migrateWorkspaceStateDir(rawKey, resolvedKey);
  migrateLegacyCursorMobileStore(resolvedKey);
  mkdirSync(stateDir(), { recursive: true });
  const target: LocalTarget = { kind: "local", path: resolved };
  writeFileSync(activeWorkspaceFile(), JSON.stringify(target, null, 2), "utf8");
  return target;
}

export function setSshWorkspace(input: {
  user: string;
  host: string;
  port?: number;
  identity?: string | null;
  cwd: string;
}) {
  const target: SshTarget = {
    kind: "ssh",
    user: input.user.trim(),
    host: input.host.trim(),
    port: input.port && input.port > 0 ? input.port : 22,
    identity: input.identity?.trim() || null,
    cwd: input.cwd.trim().replace(/\\/g, "/"),
  };
  if (!target.user || !target.host || !target.cwd) {
    throw new Error("Неповні SSH-параметри");
  }
  if (!target.cwd.startsWith("/")) {
    throw new Error("Віддалений cwd має бути абсолютним шляхом");
  }
  mkdirSync(stateDir(), { recursive: true });
  writeFileSync(activeWorkspaceFile(), JSON.stringify(target, null, 2), "utf8");
  return target;
}

export function clearWorkspaceTarget() {
  try {
    unlinkSync(activeWorkspaceFile());
  } catch {
    return;
  }
}

export function requireWorkspaceTarget() {
  const target = getWorkspaceTarget();
  if (!target) throw new Error("Не обрано робочу директорію");
  return target;
}

export function workspaceCwd() {
  const target = getWorkspaceTarget();
  if (!target) return "";
  return target.kind === "local" ? target.path : target.cwd;
}
