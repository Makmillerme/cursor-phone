import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

function env(name: string) {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

function homeDir() {
  return env("CURSOR_PHONE_HOME") ?? env("HOME") ?? os.homedir();
}

function stateDir() {
  return env("CURSOR_PHONE_STATE") ?? path.join(homeDir(), ".cursor-phone");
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
      return { kind: "local", path: resolved };
    }
    return null;
  } catch {
    return null;
  }
}

export function setLocalWorkspace(dir: string) {
  const resolved = path.resolve(dir);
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
