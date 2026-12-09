import { randomUUID } from "node:crypto";
import path from "node:path";

import * as pty from "node-pty";

import { phoneBrowserEnv } from "@/lib/phone-browser-env";
import { requireWorkspace } from "@/lib/runtime-config";
import { resolveShell } from "@/lib/shell-resolve";
import { remoteCdCommand, shellQuote, sshArgs } from "@/lib/ssh";
import { requireWorkspaceTarget } from "@/lib/workspace-target";

export type PtyKind = "user" | "agent";

export type PtyInfo = {
  id: string;
  kind: PtyKind;
  title: string;
  command: string | null;
  running: boolean;
  exitCode: number | null;
  signal: string | null;
};

type ExitStatus = { exitCode: number | null; signal: string | null };

type Slot = {
  id: string;
  kind: PtyKind;
  title: string;
  command: string | null;
  term: pty.IPty | null;
  listeners: Set<(text: string) => void>;
  buffer: string;
  byteLimit: number;
  truncated: boolean;
  running: boolean;
  exitCode: number | null;
  signal: string | null;
  waiters: Array<(status: ExitStatus) => void>;
};

const globalHub = globalThis as unknown as {
  cursorPhonePtys?: Map<string, Slot>;
  cursorPhonePtyWatchers?: Set<() => void>;
};

function slots() {
  if (!globalHub.cursorPhonePtys) globalHub.cursorPhonePtys = new Map();
  return globalHub.cursorPhonePtys;
}

const globalTimer = globalThis as unknown as { cursorPhonePtyTimer?: NodeJS.Timeout; cursorPhonePtyNames?: Map<string, string> };

function ensureNameWatcher() {
  if (globalTimer.cursorPhonePtyTimer) return;
  globalTimer.cursorPhonePtyNames = new Map();
  globalTimer.cursorPhonePtyTimer = setInterval(() => {
    let changed = false;
    const names = globalTimer.cursorPhonePtyNames!;
    for (const slot of slots().values()) {
      if (slot.kind !== "user" || !slot.running) continue;
      const name = processName(slot);
      if (names.get(slot.id) !== name) {
        names.set(slot.id, name);
        changed = true;
      }
    }
    if (changed) notify();
  }, 1500);
  globalTimer.cursorPhonePtyTimer.unref?.();
}

function watchers() {
  if (!globalHub.cursorPhonePtyWatchers) globalHub.cursorPhonePtyWatchers = new Set();
  return globalHub.cursorPhonePtyWatchers;
}

function notify() {
  for (const listener of watchers()) {
    try {
      listener();
    } catch {
      watchers().delete(listener);
    }
  }
}

function trimBuffer(slot: Slot) {
  if (slot.byteLimit <= 0) return;
  const bytes = Buffer.byteLength(slot.buffer, "utf8");
  if (bytes <= slot.byteLimit) return;
  slot.truncated = true;
  let start = Math.max(0, slot.buffer.length - slot.byteLimit);
  while (start < slot.buffer.length && (slot.buffer.charCodeAt(start) & 0xc0) === 0x80) {
    start += 1;
  }
  slot.buffer = slot.buffer.slice(start);
}

function attach(slot: Slot) {
  const term = slot.term;
  if (!term) {
    slots().set(slot.id, slot);
    notify();
    return slot.id;
  }
  term.onData((chunk: string) => {
    slot.buffer += chunk;
    trimBuffer(slot);
    for (const listener of slot.listeners) listener(chunk);
  });
  term.onExit(({ exitCode, signal }) => {
    slot.running = false;
    slot.exitCode = typeof exitCode === "number" ? exitCode : null;
    slot.signal = signal ? String(signal) : null;
    const note = "\r\n[сесію термінала завершено]\r\n";
    slot.buffer += note;
    trimBuffer(slot);
    for (const listener of slot.listeners) listener(note);
    const status = { exitCode: slot.exitCode, signal: slot.signal };
    for (const waiter of slot.waiters.splice(0)) waiter(status);
    notify();
  });
  slots().set(slot.id, slot);
  ensureNameWatcher();
  notify();
  return slot.id;
}

const TERM_LIKE =
  /^(xterm|xterm-\d+color|vt\d+|ansi|dumb|screen|tmux|cons\d*|cygwin)$/i;

function prettyProcess(raw: string, fallback: string) {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const name = base.replace(/\.(exe|cmd|bat|ps1)$/i, "").replace(/^-/, "");
  if (!name || TERM_LIKE.test(name)) return fallback;
  const lower = name.toLowerCase();
  if (lower === "cursor-agent" || lower === "agent") return "cursor";
  return lower;
}

function fallbackName(slot: Slot) {
  if (slot.kind === "agent") return "cursor";
  if (slot.command) {
    const fromCommand = prettyProcess(slot.command.split(/\s+/)[0] ?? "", "");
    if (fromCommand) return fromCommand;
  }
  try {
    return prettyProcess(resolveShell().file, "shell");
  } catch {
    return "shell";
  }
}

function processName(slot: Slot) {
  if (!slot.term) return fallbackName(slot);
  try {
    return prettyProcess(String(slot.term.process || ""), fallbackName(slot));
  } catch {
    return fallbackName(slot);
  }
}

function displayTitle(slot: Slot) {
  if (slot.command === "agent shell") return "agent shell";
  if (!slot.running) return slot.title;
  return processName(slot);
}

function infoOf(slot: Slot): PtyInfo {
  return {
    id: slot.id,
    kind: slot.kind,
    title: displayTitle(slot),
    command: slot.command,
    running: slot.running,
    exitCode: slot.exitCode,
    signal: slot.signal,
  };
}

export function listPtys(): PtyInfo[] {
  return [...slots().values()].map(infoOf);
}

function withEnter(data: string) {
  if (/\r|\n$/.test(data)) return data;
  return `${data}\r`;
}

export function ensureAgentShell() {
  const g = globalThis as unknown as { cursorPhoneAgentShellId?: string };
  if (g.cursorPhoneAgentShellId) {
    const existing = slots().get(g.cursorPhoneAgentShellId);
    if (existing) {
      if (!existing.running) {
        existing.running = true;
        existing.exitCode = null;
        existing.signal = null;
        notify();
      }
      return existing.id;
    }
  }
  const id = randomUUID();
  g.cursorPhoneAgentShellId = id;
  slots().set(id, {
    id,
    kind: "agent",
    title: "agent shell",
    command: "agent shell",
    term: null,
    listeners: new Set(),
    buffer: "",
    byteLimit: 1_048_576,
    truncated: false,
    running: true,
    exitCode: null,
    signal: null,
    waiters: [],
  });
  notify();
  return id;
}

export function appendAgentShell(chunk: string) {
  if (!chunk) return ensureAgentShell();
  const id = ensureAgentShell();
  const slot = slots().get(id);
  if (!slot) return id;
  slot.running = true;
  slot.buffer += chunk;
  trimBuffer(slot);
  for (const listener of slot.listeners) listener(chunk);
  return id;
}

export function sendUserCommand(data: string, id?: string, submit = true) {
  const text = submit ? withEnter(data) : data;
  let target = id?.trim() || "";
  if (!target) {
    const user = listPtys().find((item) => item.kind === "user" && item.running);
    target = user?.id ?? openPty();
  }
  ptyInput(target, text);
  return target;
}

function tailText(text: string, max = 6000) {
  if (text.length <= max) return text;
  return text.slice(text.length - max);
}

export function ptySnapshots(id?: string) {
  const chosen = id
    ? [slots().get(id)].filter((slot): slot is Slot => Boolean(slot))
    : [...slots().values()];
  if (id && chosen.length === 0) throw new Error("Термінал не знайдено");
  return chosen.map((slot) => ({
    ...infoOf(slot),
    output: tailText(slot.buffer),
    truncated: slot.truncated || slot.buffer.length > 6000,
  }));
}

export function subscribePtyRegistry(listener: () => void) {
  watchers().add(listener);
  return () => watchers().delete(listener);
}

function ptyUtf8Env(base: Record<string, string | undefined> = process.env) {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(base)) {
    if (typeof value === "string") env[key] = value;
  }
  env.TERM = "xterm-256color";
  env.COLORTERM = "truecolor";
  env.PYTHONIOENCODING = "utf-8";
  if (process.platform !== "win32") {
    // Only C/POSIX UTF-8 locales ship in this proot image; en_US.UTF-8 warns on bash -l.
    const raw = (env.LANG || env.LC_ALL || "").toLowerCase();
    const utf8 = raw === "c.utf-8" || raw === "c.utf8" ? (env.LANG || env.LC_ALL || "C.UTF-8") : "C.UTF-8";
    env.LANG = utf8;
    env.LC_ALL = utf8;
    env.LC_CTYPE = utf8;
    env.LC_COLLATE = utf8;
  }
  return env;
}

export function openPty(rows = 24, cols = 80) {
  const target = requireWorkspaceTarget();
  const id = randomUUID();
  const width = Math.max(cols, 80);
  const height = Math.max(rows, 24);
  let term: pty.IPty;

  if (target.kind === "ssh") {
    term = pty.spawn("ssh", sshArgs(target, remoteCdCommand(target.cwd, "exec $SHELL -l"), true), {
      name: "xterm-256color",
      cols: width,
      rows: height,
      env: ptyUtf8Env(),
    });
  } else {
    const shell = resolveShell();
    term = pty.spawn(shell.file, shell.args, {
      name: "xterm-256color",
      cols: width,
      rows: height,
      cwd: target.path,
      env: {
        ...ptyUtf8Env(),
        CURSOR_PHONE_SHELL: shell.file,
        CURSOR_MOBILE_SHELL: shell.file,
      },
    });
  }

  return attach({
    id,
    kind: "user",
    title: prettyProcess(target.kind === "ssh" ? "ssh" : resolveShell().file, target.kind === "ssh" ? "ssh" : "shell"),
    command: null,
    term,
    listeners: new Set(),
    buffer: "",
    byteLimit: 0,
    truncated: false,
    running: true,
    exitCode: null,
    signal: null,
    waiters: [],
  });
}

function insideLocalWorkspace(cwd: string) {
  const root = requireWorkspace();
  const resolved = path.resolve(cwd);
  const relative = path.relative(root, resolved);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function insideRemoteWorkspace(root: string, cwd: string) {
  const normalizedRoot = root.replace(/\/+$/, "") || "/";
  const normalized = cwd.replace(/\/+$/, "") || "/";
  return normalized === normalizedRoot || normalized.startsWith(`${normalizedRoot}/`);
}

export function openAgentPty(options: {
  command: string;
  args?: string[];
  cwd?: string | null;
  env?: { name: string; value: string }[];
  outputByteLimit?: number | null;
  title?: string;
}) {
  const command = options.command.trim();
  if (!command) throw new Error("Порожня команда");
  const target = requireWorkspaceTarget();
  const args = options.args ?? [];
  const title =
    options.title?.trim() ||
    [command, ...args].join(" ").replace(/\s+/g, " ").trim().slice(0, 48) ||
    "Cursor";

  const id = randomUUID();
  let term: pty.IPty;

  if (target.kind === "ssh") {
    const cwd = options.cwd?.trim() || target.cwd;
    if (!insideRemoteWorkspace(target.cwd, cwd)) throw new Error("cwd поза робочою директорією");
    const exports = (options.env ?? [])
      .map((item) => `export ${shellQuote(item.name)}=${shellQuote(item.value)}`)
      .join("; ");
    const line = [command, ...args].map((part) => shellQuote(part)).join(" ");
    const remote = remoteCdCommand(cwd, `${exports ? `${exports}; ` : ""}${line}`);
    term = pty.spawn("ssh", sshArgs(target, remote, false), {
      name: "xterm-256color",
      cols: 120,
      rows: 32,
      env: ptyUtf8Env(),
    });
  } else {
    const cwd = options.cwd?.trim() ? path.resolve(options.cwd) : requireWorkspace();
    if (!insideLocalWorkspace(cwd)) throw new Error("cwd поза робочою директорією");
    const env: Record<string, string> = {
      ...ptyUtf8Env(),
      ...phoneBrowserEnv(),
    };
    for (const item of options.env ?? []) {
      if (item?.name) env[item.name] = String(item.value ?? "");
    }
    try {
      term = pty.spawn(command, args, {
        name: "xterm-256color",
        cols: 120,
        rows: 32,
        cwd,
        env,
      });
    } catch {
      const shell = resolveShell();
      const line = [command, ...args]
        .map((part) => (/\s/.test(part) ? `"${part.replaceAll('"', '\\"')}"` : part))
        .join(" ");
      const shellArgs =
        process.platform === "win32"
          ? shell.file.toLowerCase().includes("cmd")
            ? ["/d", "/s", "/c", line]
            : ["-NoLogo", "-Command", line]
          : ["-lc", line];
      term = pty.spawn(shell.file, shellArgs, {
        name: "xterm-256color",
        cols: 120,
        rows: 32,
        cwd,
        env,
      });
    }
  }

  return attach({
    id,
    kind: "agent",
    title: `Cursor · ${title}`,
    command: [command, ...args].join(" "),
    term,
    listeners: new Set(),
    buffer: "",
    byteLimit: Math.max(0, options.outputByteLimit ?? 1_048_576),
    truncated: false,
    running: true,
    exitCode: null,
    signal: null,
    waiters: [],
  });
}

export function ptyInput(id: string, data: string) {
  const slot = slots().get(id);
  if (!slot) throw new Error("Термінал уже закритий");
  if (!slot.running) return;
  if (!slot.term) {
    slot.buffer += data;
    trimBuffer(slot);
    for (const listener of slot.listeners) listener(data);
    return;
  }
  slot.term.write(data);
}

export function ptyResize(id: string, rows: number, cols: number) {
  const slot = slots().get(id);
  if (!slot || !slot.running || !slot.term) return;
  if (rows >= 2 && cols >= 2) slot.term.resize(cols, rows);
}

export function ptyClose(id: string) {
  const slot = slots().get(id);
  if (!slot) return;
  // agent shell is the CLI mirror — closing it would wipe live output.
  if (slot.command === "agent shell") return;
  const g = globalThis as unknown as { cursorPhoneAgentShellId?: string };
  if (g.cursorPhoneAgentShellId === id) g.cursorPhoneAgentShellId = undefined;
  slots().delete(id);
  notify();
  queueMicrotask(() => {
    try {
      slot.term?.kill();
    } catch {
      // Process may already be gone.
    }
  });
}

export function closeAllPtys() {
  for (const id of [...slots().keys()]) ptyClose(id);
}

export function ptyKill(id: string) {
  const slot = slots().get(id);
  if (!slot) throw new Error("Термінал не знайдено");
  if (!slot.running) return;
  if (!slot.term) {
    slot.running = false;
    notify();
    return;
  }
  try {
    slot.term.kill();
  } catch {
    // ignore
  }
}

export function ptyOutput(id: string) {
  const slot = slots().get(id);
  if (!slot) throw new Error("Термінал не знайдено");
  return {
    output: slot.buffer,
    truncated: slot.truncated,
    exitStatus: slot.running
      ? null
      : {
          exitCode: slot.exitCode,
          signal: slot.signal,
        },
  };
}

export function ptyWaitForExit(id: string) {
  const slot = slots().get(id);
  if (!slot) return Promise.reject(new Error("Термінал не знайдено"));
  if (!slot.running) {
    return Promise.resolve({ exitCode: slot.exitCode, signal: slot.signal });
  }
  return new Promise<ExitStatus>((resolve) => {
    slot.waiters.push(resolve);
  });
}

export function subscribePty(
  id: string,
  listener: (text: string) => void,
): { replay: string; unsubscribe: () => void } | null {
  const slot = slots().get(id);
  if (!slot) return null;
  slot.listeners.add(listener);
  return {
    replay: slot.buffer,
    unsubscribe: () => slot.listeners.delete(listener),
  };
}
