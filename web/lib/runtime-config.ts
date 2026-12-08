import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  clearWorkspaceTarget,
  getWorkspaceTarget,
  setLocalWorkspace,
  targetKey,
  workspaceCwd,
} from "@/lib/workspace-target";

function env(name: string) {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

function homeDir() {
  return env("CURSOR_PHONE_HOME") ?? env("HOME") ?? os.homedir();
}

/** App state: transcripts, pid files, local thread store. */
export function stateDir() {
  return env("CURSOR_PHONE_STATE") ?? path.join(homeDir(), ".cursor-phone");
}

/** Suggested start path for the workspace picker (env or home). */
export function workspaceSuggestion() {
  const forced = env("CURSOR_PHONE_WORKSPACE");
  if (forced) return path.resolve(forced);
  return homeDir();
}

export function getActiveWorkspace(): string | null {
  const cwd = workspaceCwd();
  return cwd || null;
}

export function setActiveWorkspace(dir: string) {
  return setLocalWorkspace(dir).path;
}

export function clearActiveWorkspace() {
  clearWorkspaceTarget();
}

/** Project checkout root (phone: /root/cursor-phone). */
export function projectRoot() {
  return (
    env("CURSOR_PHONE_ROOT") ??
    path.resolve(process.cwd(), process.cwd().endsWith(`${path.sep}web`) ? ".." : ".")
  );
}

/** Workspace cwd for agent, terminal, files, and threads. Empty until the user picks one. */
export function workspaceDir() {
  return workspaceCwd();
}

export function requireWorkspace() {
  const cwd = workspaceDir();
  if (!cwd) throw new Error("Не обрано робочу директорію");
  return cwd;
}

function workspaceStateDir() {
  const target = getWorkspaceTarget();
  if (!target) return path.join(stateDir(), "no-workspace");
  const key = encodeURIComponent(targetKey(target));
  return path.join(stateDir(), "workspaces", key);
}

export function webDir() {
  return env("CURSOR_PHONE_WEB") ?? path.join(projectRoot(), "web");
}

export function ptyHostPath() {
  return env("CURSOR_PHONE_PTY_HOST") ?? path.join(webDir(), "pty-host.py");
}

/** Optional override for the interactive shell used by the Terminal tab. */
export function shellOverride() {
  return env("CURSOR_PHONE_SHELL");
}

export function agentBin() {
  const fromEnv = env("CURSOR_AGENT_BIN");
  if (fromEnv) return fromEnv;
  if (process.platform === "win32") {
    const local = process.env.LOCALAPPDATA;
    if (local) {
      const cmd = path.join(local, "cursor-agent", "agent.cmd");
      if (existsSync(cmd)) return cmd;
    }
  }
  const unix = path.join(homeDir(), ".local", "bin", "agent");
  if (existsSync(unix)) return unix;
  return process.platform === "win32"
    ? path.join(process.env.LOCALAPPDATA || "", "cursor-agent", "agent.cmd")
    : unix;
}

export function agentBinExists() {
  try {
    return existsSync(agentBin());
  } catch {
    return false;
  }
}

export function cursorHome() {
  return env("CURSOR_HOME") ?? path.join(homeDir(), ".cursor");
}

export function phoneTranscriptsDir() {
  return path.join(workspaceStateDir(), "transcripts");
}

export function phoneThreadsFile() {
  return path.join(workspaceStateDir(), "threads.json");
}

export function phoneTombstoneFile() {
  return path.join(workspaceStateDir(), "deleted-threads.json");
}

export function phoneThreadListCacheFile() {
  return path.join(workspaceStateDir(), "thread-list-cache.json");
}

export function setupStateFile() {
  return path.join(stateDir(), "setup.json");
}

export function settingsStateFile() {
  return path.join(stateDir(), "settings.json");
}

export function skillRoots(): { dir: string; source: "cursor" | "grok" }[] {
  const home = homeDir();
  const root = projectRoot();
  return [
    { dir: path.join(cursorHome(), "skills"), source: "cursor" },
    { dir: path.join(cursorHome(), "skills-cursor"), source: "cursor" },
    { dir: path.join(root, ".cursor", "skills"), source: "cursor" },
    { dir: path.join(home, ".grok", "skills"), source: "grok" },
    { dir: path.join(home, ".grok", "managed-skills"), source: "grok" },
    { dir: path.join(home, ".grok", "bundled", "skills"), source: "grok" },
    { dir: path.join(root, ".grok", "skills"), source: "grok" },
  ];
}

export function commandDirs() {
  return [path.join(cursorHome(), "commands"), path.join(projectRoot(), ".cursor", "commands")];
}

export function serenaPython() {
  return (
    env("SERENA_PYTHON") ??
    path.join(homeDir(), ".local", "share", "uv", "tools", "serena-agent", "bin", "python")
  );
}

export function serenaDashboardScript() {
  return env("SERENA_DASHBOARD_SCRIPT") ?? path.join(webDir(), "scripts", "serena-dashboard.py");
}
