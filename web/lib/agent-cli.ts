import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import { agentBin, agentBinExists } from "@/lib/runtime-config";
import { spawnScript } from "@/lib/spawn-script";

export type AgentAuth = {
  loggedIn: boolean;
  email: string | null;
  raw: string;
  /** false = probe failed (timeout/spawn); callers must not treat as logged out. */
  probed: boolean;
};

export function runAgent(args: string[], options?: { cwd?: string; timeoutMs?: number; env?: NodeJS.ProcessEnv }) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve, reject) => {
    const bin = agentBin();
    const child = spawnScript(bin, args, {
      cwd: options?.cwd,
      env: { ...process.env, ...options?.env, NO_OPEN_BROWSER: options?.env?.NO_OPEN_BROWSER },
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("Час команди agent вичерпано"));
    }, options?.timeoutMs ?? 60_000);
    child.stdout?.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

export async function agentVersion() {
  if (!agentBinExists()) return null;
  try {
    const result = await runAgent(["--version"], { timeoutMs: 20_000 });
    const text = (result.stdout || result.stderr).trim();
    return text.split(/\r?\n/).find(Boolean) || null;
  } catch {
    return null;
  }
}

export async function agentAuthStatus(): Promise<AgentAuth> {
  if (!agentBinExists()) {
    return { loggedIn: false, email: null, raw: "", probed: true };
  }
  try {
    const result = await runAgent(["status"], { timeoutMs: 12_000 });
    const raw = `${result.stdout}
${result.stderr}`.trim();
    const match = raw.match(/logged in as\s+(\S+)/i);
    const email = match?.[1] ?? null;
    const loggedIn = /logged in as/i.test(raw) && !/not logged|log in|unauthor/i.test(raw);
    return { loggedIn: Boolean(loggedIn && email), email, raw, probed: true };
  } catch (error) {
    return {
      loggedIn: false,
      email: null,
      raw: error instanceof Error ? error.message : String(error),
      probed: false,
    };
  }
}

export async function agentLogout() {
  if (!agentBinExists()) return { ok: true, raw: "agent missing", auth: { loggedIn: false, email: null as string | null, raw: "" } };
  const before = await agentAuthStatus();
  if (!before.loggedIn) {
    return { ok: true, raw: "already logged out", auth: before };
  }
  const result = await runAgent(["logout"], { timeoutMs: 30_000 });
  const auth = await agentAuthStatus();
  return {
    ok: !auth.loggedIn,
    raw: `${result.stdout}
${result.stderr}`.trim() || before.raw,
    auth,
  };
}

export function installAgentCommand() {
  if (process.platform === "win32") {
    return {
      file: "powershell.exe",
      args: [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        "irm 'https://cursor.com/install?win32=true' | iex",
      ],
    };
  }
  return {
    file: "bash",
    args: ["-lc", "curl https://cursor.com/install -fsS | bash"],
  };
}

export function streamProcess(
  file: string,
  args: string[],
  onChunk: (text: string) => void,
  options?: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number },
) {
  return new Promise<number>((resolve, reject) => {
    const child = spawnScript(file, args, {
      cwd: options?.cwd,
      env: { ...process.env, ...options?.env },
      windowsHide: false,
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("Час встановлення вичерпано"));
    }, options?.timeoutMs ?? 600_000);
    child.stdout?.on("data", (chunk: Buffer) => onChunk(chunk.toString("utf8")));
    child.stderr?.on("data", (chunk: Buffer) => onChunk(chunk.toString("utf8")));
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve(code ?? 1);
    });
  });
}

export function startAgentLogin(onChunk: (text: string) => void) {
  const bin = agentBin();
  if (!existsSync(bin) && !agentBinExists()) {
    return Promise.reject(new Error("Спочатку встанови Cursor CLI"));
  }
  let child: ReturnType<typeof spawnScript> | null = null;
  let settled = false;
  const done = new Promise<number>((resolve, reject) => {
    child = spawnScript(bin, ["login"], {
      // Mobile opens the auth URL itself (Termux Chrome / window.open); avoid a broken host opener.
      env: { ...process.env, BROWSER: "true", NO_OPEN_BROWSER: "1" },
      windowsHide: false,
    });
    const timer = setTimeout(() => {
      child?.kill();
      if (!settled) {
        settled = true;
        reject(new Error("Час входу вичерпано"));
      }
    }, 600_000);
    child.stdout?.on("data", (chunk: Buffer) => onChunk(chunk.toString("utf8")));
    child.stderr?.on("data", (chunk: Buffer) => onChunk(chunk.toString("utf8")));
    child.on("error", (error) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        resolve(code ?? 1);
      }
    });
  });
  return {
    done,
    stop() {
      child?.kill();
    },
  };
}

function parseBuild(text: string | null | undefined) {
  if (!text) return null;
  const match = text.match(/(\d{4}\.\d{2}\.\d{2}-[a-f0-9]+)/i);
  return match?.[1] ?? null;
}

/** Newest Cursor build under ~/.local/share/cursor-agent/versions (not Grok PATH agent). */
function installedCursorBuild(): string | null {
  const root = path.join(homedir(), ".local", "share", "cursor-agent", "versions");
  if (!existsSync(root)) return null;
  let best: string | null = null;
  try {
    for (const name of readdirSync(root)) {
      const build = parseBuild(name);
      if (!build) continue;
      if (!existsSync(path.join(root, name, "cursor-agent"))) continue;
      if (!best || build > best) best = build;
    }
  } catch {
    return null;
  }
  return best;
}

export type AgentUpdateInfo = {
  current: string | null;
  latest: string | null;
  available: boolean;
};

async function latestPublishedVersion() {
  const url =
    process.platform === "win32" ? "https://cursor.com/install?win32=true" : "https://cursor.com/install";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
    const text = await response.text();
    return parseBuild(text);
  } finally {
    clearTimeout(timer);
  }
}

export async function checkAgentUpdate(): Promise<AgentUpdateInfo> {
  const currentRaw = await agentVersion();
  // Never treat Grok/unified `--version` as Cursor build — that always false-positives vs cursor.com.
  const current = parseBuild(currentRaw) ?? installedCursorBuild();
  let latest: string | null = null;
  try {
    latest = await latestPublishedVersion();
  } catch {
    latest = null;
  }
  if (!latest && agentBinExists()) {
    try {
      const about = await runAgent(["about", "--format", "json"], { timeoutMs: 25_000 });
      const parsed = JSON.parse(about.stdout || "{}") as {
        latest?: string;
        latestVersion?: string;
        version?: string;
        currentVersion?: string;
        upToDate?: boolean;
        updateAvailable?: boolean;
      };
      latest =
        parseBuild(parsed.latest) ??
        parseBuild(parsed.latestVersion) ??
        parseBuild(about.stdout + about.stderr);
      const aboutCurrent =
        parseBuild(parsed.version) ?? parseBuild(parsed.currentVersion) ?? current;
      if (!current) {
        return {
          current: aboutCurrent,
          latest,
          // Only trust about flags when both sides are real Cursor builds.
          available: Boolean(
            aboutCurrent &&
              latest &&
              aboutCurrent !== latest &&
              (parsed.updateAvailable === true || parsed.upToDate === false),
          ),
        };
      }
    } catch {
      // ignore
    }
  }
  const currentBuild = parseBuild(current) ?? current;
  const latestBuild = parseBuild(latest) ?? latest;
  return {
    current: currentBuild ?? currentRaw,
    latest: latestBuild,
    available: Boolean(
      currentBuild &&
        latestBuild &&
        parseBuild(currentBuild) &&
        parseBuild(latestBuild) &&
        currentBuild !== latestBuild,
    ),
  };
}

export async function killCursorAgentProcesses() {
  if (process.platform !== "win32") return;
  const root = (process.env.LOCALAPPDATA || "").replace(/'/g, "''");
  if (!root) return;
  const script = `
$root = (Join-Path '${root}' 'cursor-agent').ToLower()
Get-CimInstance Win32_Process | ForEach-Object {
  $path = $_.ExecutablePath
  $cmd = $_.CommandLine
  $hit = $false
  if ($path -and $path.ToLower().StartsWith($root)) { $hit = $true }
  if ($cmd -and $cmd.ToLower().Contains('\\cursor-agent\\')) { $hit = $true }
  if ($hit -and $_.ProcessId -ne ${process.pid}) {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
  }
}
`;
  await new Promise<void>((resolve) => {
    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script],
      { windowsHide: true, stdio: "ignore" },
    );
    const timer = setTimeout(() => {
      child.kill();
      resolve();
    }, 15_000);
    child.on("close", () => {
      clearTimeout(timer);
      resolve();
    });
    child.on("error", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

export async function tryAgentUpdate(onChunk: (text: string) => void) {
  await killCursorAgentProcesses();
  await new Promise((resolve) => setTimeout(resolve, 1200));

  if (agentBinExists()) {
    try {
      const code = await streamProcess(agentBin(), ["update"], onChunk, { timeoutMs: 300_000 });
      if (code === 0) {
        const after = await checkAgentUpdate().catch(() => null);
        if (after && !after.available) return 0;
        onChunk("\nPATH agent оновився, але Cursor build ще не актуальний — пробую інсталер…\n");
      } else {
        onChunk("\nagent update завершився з помилкою — пробую інсталер…\n");
      }
    } catch {
      onChunk("\nagent update недоступний — пробую інсталер…\n");
    }
    const info = await checkAgentUpdate().catch(() => null);
    if (info && !info.available && info.current) {
      onChunk("\nВстановлена версія вже актуальна, інсталер не запускаю.\n");
      return 0;
    }
  }

  await killCursorAgentProcesses();
  await new Promise((resolve) => setTimeout(resolve, 800));
  const cmd = installAgentCommand();
  return streamProcess(cmd.file, cmd.args, onChunk);
}
