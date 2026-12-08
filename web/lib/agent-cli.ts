import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

import { agentBin, agentBinExists } from "@/lib/runtime-config";
import { spawnScript } from "@/lib/spawn-script";

export type AgentAuth = {
  loggedIn: boolean;
  email: string | null;
  raw: string;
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
    return { loggedIn: false, email: null, raw: "" };
  }
  try {
    const result = await runAgent(["status"], { timeoutMs: 30_000 });
    const raw = `${result.stdout}\n${result.stderr}`.trim();
    const match = raw.match(/logged in as\s+(\S+)/i);
    const email = match?.[1] ?? null;
    const loggedIn = /logged in as/i.test(raw) && !/not logged|log in|unauthor/i.test(raw);
    return { loggedIn: Boolean(loggedIn && email), email, raw };
  } catch (error) {
    return {
      loggedIn: false,
      email: null,
      raw: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function agentLogout() {
  if (!agentBinExists()) return { ok: true, raw: "agent missing" };
  const result = await runAgent(["logout"], { timeoutMs: 30_000 });
  return { ok: result.code === 0, raw: `${result.stdout}\n${result.stderr}`.trim() };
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
  return new Promise<number>((resolve, reject) => {
    const child = spawnScript(bin, ["login"], {
      env: { ...process.env },
      windowsHide: false,
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("Час входу вичерпано"));
    }, 600_000);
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

function parseBuild(text: string | null | undefined) {
  if (!text) return null;
  const match = text.match(/(\d{4}\.\d{2}\.\d{2}-[a-f0-9]+)/i);
  return match?.[1] ?? null;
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
  const current = parseBuild(currentRaw) ?? currentRaw;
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
      if (!current) {
        return {
          current: parseBuild(parsed.version) ?? parseBuild(parsed.currentVersion) ?? current,
          latest,
          available: parsed.updateAvailable === true || parsed.upToDate === false,
        };
      }
    } catch {
      // ignore
    }
  }
  return {
    current,
    latest,
    available: Boolean(latest && current && latest !== current),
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
      if (code === 0) return 0;
      onChunk("\nagent update завершився з помилкою — пробую інсталер…\n");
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
