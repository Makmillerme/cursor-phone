import { existsSync } from "node:fs";
import path from "node:path";

import { mobileEnv, mobileHomeDir, mobileStateDir } from "@/lib/mobile-env";
import {
  clearWorkspaceTarget,
  getWorkspaceTarget,
  setLocalWorkspace,
  targetKey,
  workspaceCwd,
} from "@/lib/workspace-target";

function env(name: string) {
  return mobileEnv(name);
}

function homeDir() {
  return mobileHomeDir();
}

/** App state: transcripts, pid files, local thread store. */
export function stateDir() {
  return mobileStateDir();
}

/** Suggested start path for the workspace picker (Project sandbox). */
export function workspaceSuggestion() {
  const forced = mobileEnv("CURSOR_MOBILE_WORKSPACE", "CURSOR_PHONE_WORKSPACE");
  if (forced) return path.resolve(forced);
  try {
    // Lazy require avoided — keep import cycle free via dynamic path.
    const project = path.resolve(process.platform === "win32" ? path.join(homeDir(), "Project") : "/root/Project");
    return project;
  } catch {
    return homeDir();
  }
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

/** Project checkout root (mobile app sources). */
export function projectRoot() {
  return (
    mobileEnv("CURSOR_MOBILE_ROOT", "CURSOR_PHONE_ROOT") ??
    path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.cwd().endsWith(`${path.sep}web`) ? ".." : ".")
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

export function checkpointsRoot() {
  return path.join(workspaceStateDir(), "checkpoints");
}

export function webDir() {
  return mobileEnv("CURSOR_MOBILE_WEB", "CURSOR_PHONE_WEB") ?? path.join(projectRoot(), "web");
}

export function ptyHostPath() {
  return mobileEnv("CURSOR_MOBILE_PTY_HOST", "CURSOR_PHONE_PTY_HOST") ?? path.join(webDir(), "pty-host.py");
}

/** Optional override for the interactive shell used by the Terminal tab. */
export function shellOverride() {
  return mobileEnv("CURSOR_MOBILE_SHELL", "CURSOR_PHONE_SHELL");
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
    return existsSync(/*turbopackIgnore: true*/ agentBin());
  } catch {
    return false;
  }
}

export function cursorHome() {
  return env("CURSOR_HOME") ?? path.join(homeDir(), ".cursor");
}

/** Grok / agent CLI session store (meta.json + session.sqlite per uuid). */
export function agentHostSessionsDir() {
  return env("GROK_AGENT_HOST_SESSIONS") ?? path.join(homeDir(), ".grok", "agent-host", "sessions");
}

export function grokActiveSessionsFile() {
  return env("GROK_ACTIVE_SESSIONS") ?? path.join(homeDir(), ".grok", "active_sessions.json");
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
