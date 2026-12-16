import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";

import { spawnScript } from "@/lib/spawn-script";

import { integrationEnv } from "@/lib/integrations";
import { startDashboardWatch } from "@/lib/dashboard-watch";
import { phoneBrowserEnv } from "@/lib/phone-browser-env";
import { ensurePhoneMcp } from "@/lib/cursor-mcp-config";
import { readPhoneSettings } from "@/lib/phone-settings";
import { PHONE_RULES } from "@/lib/phone-pty-context";
import { mirrorShell } from "@/lib/agent-shell-mirror";
import { ensureAgentShell } from "@/lib/pty-hub";
import { agentBin, requireWorkspace, stateDir } from "@/lib/runtime-config";
import { remoteCdCommand, sshArgs } from "@/lib/ssh";
import { requireWorkspaceTarget, targetKey } from "@/lib/workspace-target";

type Json = Record<string, unknown>;

type Waiter = {
  resolve: (value: Json) => void;
  reject: (error: Error) => void;
};

const ACP_WIRE = 3;

type Host = {
  proc: ChildProcessWithoutNullStreams | null;
  starting: Promise<void> | null;
  nextId: number;
  pending: Map<number, Waiter>;
  mcpBound: boolean;
  dead: boolean;
  promptId: number | null;
  wire: number;
  workspaceKey: string;
};

export type AcpClientHandler = (id: number, method: string, params: Json) => Promise<void>;
export type AcpUpdateHandler = (sessionId: string, update: Json) => void;

const globalHost = globalThis as unknown as {
  cursorPhoneAcpHost?: Host;
  cursorPhoneAcpClient?: AcpClientHandler;
  cursorPhoneAcpUpdate?: AcpUpdateHandler;
  cursorPhoneParseLine?: (line: string) => void;
  cursorPhoneAcpLog?: Json[];
};

function host(): Host {
  if (!globalHost.cursorPhoneAcpHost) {
    globalHost.cursorPhoneAcpHost = {
      proc: null,
      starting: null,
      nextId: 1,
      pending: new Map(),
      mcpBound: false,
      dead: false,
      promptId: null,
      wire: 0,
      workspaceKey: "",
    };
  }
  if (typeof globalHost.cursorPhoneAcpHost.workspaceKey !== "string") {
    globalHost.cursorPhoneAcpHost.workspaceKey = "";
  }
  return globalHost.cursorPhoneAcpHost;
}

export function bindAcpHandlers(client: AcpClientHandler, update: AcpUpdateHandler) {
  globalHost.cursorPhoneAcpClient = client;
  globalHost.cursorPhoneAcpUpdate = update;
}

export function sessionParams(): Json {
  ensurePhoneMcp();
  const settings = readPhoneSettings();
  const params: Json = {
    cwd: requireWorkspace(),
    mcpServers: [],
    _meta: {
      yoloMode: settings.yoloMode,
      rules: PHONE_RULES,
      sandbox: settings.sandbox,
    },
  };
  if (settings.worktree) params._meta = { ...(params._meta as Json), worktree: true };
  return params;
}

export function markMcpBound() {
  host().mcpBound = true;
}

function agentError(error: { message?: string; data?: unknown }) {
  const detail =
    typeof error.data === "string"
      ? error.data
      : error.data != null
        ? JSON.stringify(error.data)
        : "";
  const message = [error.message || "Помилка агента", detail].filter(Boolean).join(": ");
  return new Error(message.slice(0, 500));
}

function onLine(line: string) {
  try {
    (globalHost.cursorPhoneParseLine ?? parseLine)(line);
  } catch {
    // ignore listener errors
  }
}

function parseLine(line: string) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{")) return;
  let message: Json;
  try {
    message = JSON.parse(trimmed) as Json;
  } catch {
    return;
  }
  const id = message.id;
  if (typeof id === "number" && ("result" in message || "error" in message)) {
    const waiter = host().pending.get(id);
    if (!waiter) return;
    host().pending.delete(id);
    if (message.error) waiter.reject(agentError(message.error as { message?: string }));
    else waiter.resolve((message.result as Json) ?? {});
    return;
  }
  if (typeof message.method === "string" && typeof id === "number") {
    const client = globalHost.cursorPhoneAcpClient;
    if (!client) {
      hostRespondError(id, `Unsupported method: ${message.method}`);
      return;
    }
    void client(id, message.method, (message.params as Json) ?? {}).catch((error) => {
      hostRespondError(id, error instanceof Error ? error.message : String(error));
    });
    return;
  }
  if (message.method !== "session/update") return;
  const params = message.params as { sessionId?: unknown; update?: Json; sessionUpdate?: unknown } | undefined;
  const update =
    params?.update ??
    (params && typeof params.sessionUpdate === "string" ? (params as Json) : undefined);
  if (!update) return;
  const sessionId = typeof params?.sessionId === "string" ? params.sessionId : "";
  const log = globalHost.cursorPhoneAcpLog ?? [];
  log.push({
    sessionUpdate: update.sessionUpdate,
    toolCallId: update.toolCallId,
    title: update.title,
    kind: update.kind,
    status: update.status,
  });
  globalHost.cursorPhoneAcpLog = log.slice(-24);
  mirrorShell(update);
  globalHost.cursorPhoneAcpUpdate?.(sessionId, update);
}

globalHost.cursorPhoneParseLine = parseLine;

export function acpUpdateLog() {
  return globalHost.cursorPhoneAcpLog ?? [];
}

async function startHost() {
  const slot = host();
  slot.dead = false;
  const target = requireWorkspaceTarget();
  const cwd = requireWorkspace();
  slot.workspaceKey = targetKey(target);
  const settings = readPhoneSettings();
  // Global CLI flags must precede the `acp` subcommand. Workspace is already
  // chosen in the Mobile UI — always --trust; match TUI start for MCP/yolo.
  const agentFlags = ["--trust", "--approve-mcps"];
  if (settings.yoloMode) agentFlags.push("--force");
  let proc: ChildProcessWithoutNullStreams;
  if (target.kind === "ssh") {
    const remote = remoteCdCommand(target.cwd, `exec agent ${agentFlags.join(" ")} acp`);
    proc = spawn("ssh", sshArgs(target, remote, false), {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      shell: false,
      env: process.env,
    }) as ChildProcessWithoutNullStreams;
  } else {
    const bin = agentBin();
    proc = spawnScript(bin, [...agentFlags, "acp"], {
      cwd,
      env: {
        ...process.env,
        ...integrationEnv(),
        ...phoneBrowserEnv(),
        CURSOR_MOBILE_STATE: stateDir(),
        CURSOR_PHONE_STATE: stateDir(),
      },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    }) as ChildProcessWithoutNullStreams;
  }
  slot.proc = proc;
  slot.wire = ACP_WIRE;
  const lines = createInterface({ input: proc.stdout });
  lines.on("line", onLine);
  proc.stderr.on("data", () => undefined);
  proc.on("exit", () => {
    slot.dead = true;
    slot.proc = null;
    slot.starting = null;
    slot.mcpBound = false;
    const error = new Error("Агент завершився");
    for (const waiter of slot.pending.values()) waiter.reject(error);
    slot.pending.clear();
  });
  await hostRequest("initialize", {
    protocolVersion: 1,
    clientCapabilities: {
      fs: { readTextFile: true, writeTextFile: true },
      terminal: true,
    },
    clientInfo: { name: "cursor-mobile", version: "0.1.0" },
  });
  try {
    await hostRequest("authenticate", { methodId: "cursor_login" });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Cursor CLI не залогінений. Запусти agent login. ${message}`.slice(0, 400));
  }
  ensureAgentShell();
  startDashboardWatch();
}

export async function ensureHost() {
  const slot = host();
  const target = requireWorkspaceTarget();
  const key = targetKey(target);
  if (slot.proc && !slot.dead && slot.wire !== ACP_WIRE) {
    killHost();
  }
  if (slot.proc && !slot.dead && slot.workspaceKey && slot.workspaceKey !== key) {
    killHost();
  }
  if (slot.proc && !slot.dead) {
    ensureAgentShell();
    return slot;
  }
  if (!slot.starting) {
    slot.starting = startHost().catch((error: unknown) => {
      slot.starting = null;
      throw error;
    });
  }
  await slot.starting;
  return slot;
}

export function hostRequest(method: string, params: Json, timeoutMs = 120_000) {
  const slot = host();
  const proc = slot.proc;
  if (!proc) return Promise.reject(new Error("Агент не запущений"));
  const id = slot.nextId++;
  if (method === "session/prompt") slot.promptId = id;
  const payload = JSON.stringify({ jsonrpc: "2.0", id, method, params });
  return new Promise<Json>((resolve, reject) => {
    const timer = setTimeout(() => {
      slot.pending.delete(id);
      reject(new Error("Агент не відповів вчасно"));
    }, timeoutMs);
    slot.pending.set(id, {
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
    });
    proc.stdin.write(`${payload}\n`);
  });
}

export function hostRespond(id: number, result: Json) {
  host().proc?.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);
}

export function hostRespondError(id: number, message: string) {
  host().proc?.stdin.write(
    `${JSON.stringify({
      jsonrpc: "2.0",
      id,
      error: { code: -32000, message: message.slice(0, 400) },
    })}\n`,
  );
}

export function hostCancel(sessionId: string) {
  const proc = host().proc;
  if (!proc || !sessionId) return;
  proc.stdin.write(
    `${JSON.stringify({ jsonrpc: "2.0", method: "session/cancel", params: { sessionId } })}\n`,
  );
}

export function killHost() {
  const slot = host();
  const proc = slot.proc;
  slot.proc = null;
  slot.starting = null;
  slot.mcpBound = false;
  slot.dead = true;
  slot.workspaceKey = "";
  const error = new Error("Агент зупинений");
  for (const waiter of slot.pending.values()) waiter.reject(error);
  slot.pending.clear();
  if (proc?.pid && process.platform === "win32") {
    spawn("taskkill", ["/pid", String(proc.pid), "/t", "/f"], {
      windowsHide: true,
      stdio: "ignore",
    });
  } else {
    proc?.kill();
  }
}


export function hostFinishPrompt() {
  const slot = host();
  const id = slot.promptId;
  if (id == null) return;
  const waiter = slot.pending.get(id);
  if (!waiter) return;
  slot.pending.delete(id);
  slot.promptId = null;
  waiter.resolve({ stopReason: "cancelled" });
}
export function hostAlive() {
  const slot = host();
  return Boolean(slot.proc && !slot.dead);
}
