import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";

import type { SessionCommand } from "@/lib/chat-record";
import { localServerUrls, textOf } from "@/lib/local-url";
import { rememberThread } from "@/lib/threads";

type Json = Record<string, unknown>;

export type SessionMode = { id: string; name: string };

export type PromptImage = { mimeType: string; data: string };

export type ConfigOption = {
  id: string;
  name: string;
  currentValue: string;
  options: { value: string; name: string }[];
};

export type SessionModel = {
  id: string;
  name: string;
  context: number | null;
};

export type { SessionCommand };

export type ChatEvent =
  | { type: "session"; id: string; forked?: boolean }
  | {
      type: "modes";
      current: string;
      modes: SessionMode[];
      configs: ConfigOption[];
      models: SessionModel[];
      commands: SessionCommand[];
    }
  | { type: "text"; text: string }
  | { type: "thought"; text: string }
  | {
      type: "tool";
      id: string;
      title?: string;
      kind?: string;
      status?: string;
      paths: string[];
      urls?: string[];
    }
  | { type: "done" }
  | { type: "error"; message: string };

const FALLBACK_MODES: SessionMode[] = [
  { id: "default", name: "Agent" },
  { id: "plan", name: "Plan" },
  { id: "ask", name: "Ask" },
];

type Waiter = {
  resolve: (value: Json) => void;
  reject: (error: Error) => void;
};

const ACTIVE_SESSIONS = "/root/.grok/active_sessions.json";

function pidAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function heldByOther(sessionId: string) {
  try {
    const parsed = JSON.parse(readFileSync(ACTIVE_SESSIONS, "utf8")) as unknown;
    if (!Array.isArray(parsed)) return false;
    return parsed.some((item) => {
      if (!item || typeof item !== "object") return false;
      const row = item as { session_id?: unknown; pid?: unknown };
      return row.session_id === sessionId && typeof row.pid === "number" && pidAlive(row.pid);
    });
  } catch {
    return false;
  }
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

function isHeldError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /held_by_other_process|held by other|already open|invalid request/i.test(message);
}

function optionValue(value: unknown) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && typeof (value as { value?: unknown }).value === "string") {
    return (value as { value: string }).value;
  }
  return "";
}

const GROK = "/root/.local/bin/grok";

const MAX_SESSIONS = 3;

class GrokSession {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private starting: Promise<void> | null = null;
  private nextId = 1;
  private pending = new Map<number, Waiter>();
  private listeners = new Set<(event: ChatEvent) => void>();
  private sessionId = "";
  private busy = false;
  private dead = false;
  private modes: SessionMode[] = FALLBACK_MODES.map((mode) => ({ ...mode }));
  private modeId = "default";
  private configs: ConfigOption[] = [];
  private models: SessionModel[] = [];
  private commands: SessionCommand[] = [];
  private configValues: Record<string, string> = {};
  private toolSeq = 0;
  private forked = false;

  constructor(private readonly resumeId: string | null) {}

  currentId() {
    return this.sessionId;
  }

  wasForked() {
    return this.forked;
  }

  describe() {
    return {
      modeId: this.modeId,
      modes: this.modes,
      configs: this.configs,
      models: this.models,
      commands: this.commands,
    };
  }

  isBusy() {
    return this.busy;
  }

  isDead() {
    return this.dead;
  }

  stop() {
    this.dead = true;
    this.starting = null;
    const proc = this.proc;
    this.proc = null;
    proc?.kill();
    const error = new Error("Агент зупинений");
    for (const waiter of this.pending.values()) waiter.reject(error);
    this.pending.clear();
  }

  async prompt(
    input: { text: string; images: PromptImage[]; modeId?: string; config?: Record<string, string> },
    onEvent: (event: ChatEvent) => void,
  ) {
    if (this.busy) {
      throw new Error("Агент ще відповідає на попереднє повідомлення");
    }
    this.busy = true;
    this.listeners.add(onEvent);
    try {
      await this.ensure();
      const modeId = input.modeId?.trim() ?? "";
      if (modeId && modeId !== this.modeId) {
        await this.request("session/set_mode", { sessionId: this.sessionId, modeId });
        this.modeId = modeId;
      }
      for (const [configId, value] of Object.entries(input.config ?? {})) {
        if (!this.configs.some((option) => option.id === configId)) continue;
        if (this.configValues[configId] === value) continue;
        try {
          const updated = await this.request("session/set_config_option", {
            sessionId: this.sessionId,
            configId,
            value: { value },
          });
          this.captureSetup(updated);
          this.configValues[configId] = value;
        } catch {
          // A rejected option must not block the prompt itself.
        }
      }
      onEvent({
        type: "modes",
        current: this.modeId,
        modes: this.modes,
        configs: this.configs,
        models: this.models,
        commands: this.commands,
      });

      const text = input.text.trim();
      const blocks: Json[] = [];
      if (text) blocks.push({ type: "text", text });
      for (const image of input.images) {
        blocks.push({ type: "image", mimeType: image.mimeType, data: image.data });
      }
      if (blocks.length === 0) throw new Error("Порожнє повідомлення");

      await rememberThread(this.sessionId, text || "фото");
      await this.request(
        "session/prompt",
        {
          sessionId: this.sessionId,
          prompt: blocks,
        },
        600_000,
      );
      onEvent({ type: "done" });
    } finally {
      this.listeners.delete(onEvent);
      this.busy = false;
    }
  }

  async ready() {
    await this.ensure();
    return this.sessionId;
  }

  private async ensure() {
    if (!this.starting) {
      this.starting = this.start().catch((error: unknown) => {
        this.starting = null;
        throw error;
      });
    }
    await this.starting;
  }

  private async start() {
    const proc = spawn(
      GROK,
      ["agent", "--always-approve", "--no-leader", "stdio"],
      {
        cwd: "/root",
        env: process.env,
        stdio: ["pipe", "pipe", "pipe"],
      },
    ) as ChildProcessWithoutNullStreams;

    this.proc = proc;
    const lines = createInterface({ input: proc.stdout });
    lines.on("line", (line) => this.onLine(line));
    proc.stderr.on("data", () => undefined);
    proc.on("exit", () => {
      this.dead = true;
      this.proc = null;
      this.starting = null;
      const error = new Error("Агент завершився");
      for (const waiter of this.pending.values()) waiter.reject(error);
      this.pending.clear();
    });

    const initialized = await this.request("initialize", {
      protocolVersion: 1,
      clientCapabilities: {
        fs: { readTextFile: true, writeTextFile: true },
        terminal: true,
      },
      clientInfo: { name: "cursor-phone", version: "0.1.0" },
    });
    this.captureCommands(initialized);

    if (this.resumeId && !heldByOther(this.resumeId)) {
      const params = { ...this.sessionParams(), sessionId: this.resumeId };
      try {
        let loaded: Json;
        try {
          loaded = await this.request("session/load", params, 180_000);
        } catch (error) {
          if (isHeldError(error)) throw error;
          loaded = await this.request("session/resume", params, 180_000);
        }
        this.captureSetup(loaded);
        this.sessionId = this.resumeId;
        return;
      } catch (error) {
        if (!isHeldError(error)) throw error;
        this.forked = true;
      }
    } else if (this.resumeId) {
      this.forked = true;
    }

    const created = await this.request("session/new", this.sessionParams());
    this.captureSetup(created);
    const sessionId = created.sessionId;
    if (typeof sessionId !== "string" || sessionId.length === 0) {
      throw new Error("Агент не відкрив сесію");
    }
    this.sessionId = sessionId;
  }

  private onLine(line: string) {
    try {
      this.parseLine(line);
    } catch {
      // A listener can outlive the phone request. Never let that kill the process.
    }
  }

  private parseLine(line: string) {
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
      const waiter = this.pending.get(id);
      if (!waiter) return;
      this.pending.delete(id);
      if (message.error) {
        const error = message.error as { message?: string };
        waiter.reject(agentError(error));
      } else {
        waiter.resolve((message.result as Json) ?? {});
      }
      return;
    }

    if (message.method === "session/request_permission" && typeof id === "number") {
      const params = message.params as
        | { options?: { optionId?: string; kind?: string }[] }
        | undefined;
      const allow = params?.options?.find((option) =>
        option.kind?.startsWith("allow"),
      );
      this.respond(id, {
        outcome: {
          outcome: "selected",
          optionId: allow?.optionId ?? "allow-once",
        },
      });
      return;
    }

    if (message.method !== "session/update") return;
    const params = message.params as { update?: Json } | undefined;
    const update = params?.update;
    if (!update) return;

    if (update.sessionUpdate === "agent_message_chunk") {
      const content = update.content as { text?: string } | undefined;
      const text = content?.text ?? "";
      if (text) this.emit({ type: "text", text });
    } else if (update.sessionUpdate === "agent_thought_chunk") {
      const content = update.content as { text?: string } | undefined;
      const text = content?.text ?? "";
      if (text) this.emit({ type: "thought", text });
    } else if (update.sessionUpdate === "tool_call" || update.sessionUpdate === "tool_call_update") {
      this.emit(this.readTool(update));
    } else if (update.sessionUpdate === "current_mode_update") {
      const modeId = update.currentModeId;
      if (typeof modeId === "string" && modeId.length > 0) this.modeId = modeId;
    }
  }

  private readTool(update: Json): ChatEvent {
    const rawId = update.toolCallId;
    const id = typeof rawId === "string" && rawId.length > 0 ? rawId : `tool-${this.toolSeq++}`;
    const locations = Array.isArray(update.locations) ? update.locations : [];
    const paths = locations.flatMap((location) => {
      if (!location || typeof location !== "object") return [];
      const row = location as { path?: unknown; uri?: unknown };
      if (typeof row.path === "string" && row.path.length > 0) return [row.path];
      if (typeof row.uri === "string" && row.uri.length > 0) return [row.uri];
      return [];
    });
    const event: Extract<ChatEvent, { type: "tool" }> = { type: "tool", id, paths };
    if (typeof update.title === "string" && update.title.length > 0) event.title = update.title;
    if (typeof update.kind === "string" && update.kind.length > 0) event.kind = update.kind;
    if (typeof update.status === "string" && update.status.length > 0) event.status = update.status;
    const kind = event.kind ?? "";
    if (kind !== "read" && kind !== "search") {
      const urls = localServerUrls(
        textOf({
          title: update.title,
          content: update.content,
          rawInput: update.rawInput,
          rawOutput: update.rawOutput,
        }),
      );
      if (urls.length > 0) event.urls = urls;
    }
    return event;
  }

  private captureSetup(result: Json) {
    this.captureModes(result);
    this.captureCommands(result);
    if (Array.isArray(result.configOptions)) {
      const next = result.configOptions.flatMap((item) => this.readOption(item));
      if (next.length > 0) {
        this.configs = next;
        for (const option of next) this.configValues[option.id] = option.currentValue;
      }
    }
    const models = result.models as { availableModels?: unknown } | undefined;
    if (models && Array.isArray(models.availableModels)) {
      const next = models.availableModels.flatMap((item) => this.readModel(item));
      if (next.length > 0) this.models = next;
    }
  }

  private readOption(item: unknown): ConfigOption[] {
    if (!item || typeof item !== "object") return [];
    const option = item as {
      id?: unknown;
      name?: unknown;
      currentValue?: unknown;
      options?: unknown;
    };
    if (typeof option.id !== "string" || typeof option.name !== "string") return [];
    const choices = Array.isArray(option.options)
      ? option.options.flatMap((choice) => {
          if (!choice || typeof choice !== "object") return [];
          const row = choice as { value?: unknown; name?: unknown };
          const value = optionValue(row.value);
          if (!value || typeof row.name !== "string") return [];
          return [{ value, name: row.name }];
        })
      : [];
    const currentValue = optionValue(option.currentValue) || (choices[0]?.value ?? "");
    return [{ id: option.id, name: option.name, currentValue, options: choices }];
  }

  private readModel(item: unknown): SessionModel[] {
    if (!item || typeof item !== "object") return [];
    const model = item as { modelId?: unknown; name?: unknown; _meta?: { totalContextTokens?: unknown } };
    if (typeof model.modelId !== "string" || typeof model.name !== "string") return [];
    const tokens = model._meta?.totalContextTokens;
    return [{ id: model.modelId, name: model.name, context: typeof tokens === "number" ? tokens : null }];
  }

  private captureCommands(result: Json) {
    const meta = result._meta;
    const fromMeta =
      meta && typeof meta === "object" ? (meta as Json).availableCommands : undefined;
    const raw = fromMeta ?? result.availableCommands;
    const list = Array.isArray(raw)
      ? raw
      : raw && typeof raw === "object" && Array.isArray((raw as Json).commands)
        ? ((raw as Json).commands as unknown[])
        : [];
    const next = list.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as { name?: unknown; description?: unknown; input?: { hint?: unknown } };
      const name = typeof row.name === "string" ? row.name.replace(/^\//, "").trim() : "";
      if (!/^[A-Za-z0-9_.:-]{1,64}$/.test(name)) return [];
      const description = typeof row.description === "string" ? row.description.slice(0, 180) : "";
      const hint = row.input && typeof row.input.hint === "string" ? row.input.hint.slice(0, 80) : "";
      return [{ name, description, hint }];
    });
    if (next.length > 0) this.commands = next;
  }

  private captureModes(result: Json) {
    const modes = result.modes as
      | { currentModeId?: unknown; availableModes?: { id?: unknown; name?: unknown }[] }
      | undefined;
    if (!modes || !Array.isArray(modes.availableModes)) return;
    const next = modes.availableModes.flatMap((mode) => {
      if (typeof mode.id !== "string" || typeof mode.name !== "string") return [];
      return [{ id: mode.id, name: mode.name }];
    });
    if (next.length === 0) return;
    this.modes = next;
    if (typeof modes.currentModeId === "string" && modes.currentModeId.length > 0) {
      this.modeId = modes.currentModeId;
    }
  }

  private emit(event: ChatEvent) {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        this.listeners.delete(listener);
      }
    }
  }

  private respond(id: number, result: Json) {
    this.proc?.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`,
    );
  }

  private sessionParams(): Json {
    return {
      cwd: "/root",
      mcpServers: [],
      _meta: {
        yoloMode: true,
        rules:
          "The user is on the phone app. You can open a page in their browser tab with the phone-browser tool open_page. Call it when they ask to open, show, visit, or search a site, and when a local server you started should be viewed. Pass an absolute http(s) URL. Do not say a page is open unless the tool succeeds.",
      },
    };
  }

  private request(method: string, params: Json, timeoutMs = 120_000) {
    const proc = this.proc;
    if (!proc) return Promise.reject(new Error("Агент не запущений"));

    const id = this.nextId++;
    const payload = JSON.stringify({ jsonrpc: "2.0", id, method, params });

    return new Promise<Json>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("Агент не відповів вчасно"));
      }, timeoutMs);

      this.pending.set(id, {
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
}

type Pool = {
  sessions: Map<string, GrokSession>;
  liveId: string | null;
};

const globalPool = globalThis as unknown as { cursorPhonePool?: Pool };

function getPool() {
  if (!globalPool.cursorPhonePool) {
    globalPool.cursorPhonePool = { sessions: new Map(), liveId: null };
  }
  return globalPool.cursorPhonePool;
}

function ensureCapacity(pool: Pool) {
  if (pool.sessions.size < MAX_SESSIONS) return;
  for (const [id, session] of pool.sessions) {
    if (session.isDead() || !session.isBusy()) {
      session.stop();
      pool.sessions.delete(id);
      if (pool.liveId === id) pool.liveId = null;
      if (pool.sessions.size < MAX_SESSIONS) return;
    }
  }
  throw new Error("Зараз уже три треди пишуть. Зачекай, поки один звільниться.");
}

export function dropSession(id: string) {
  const pool = getPool();
  const session = pool.sessions.get(id);
  if (!session) return;
  session.stop();
  pool.sessions.delete(id);
  if (pool.liveId === id) pool.liveId = null;
}

export async function createThread() {
  const pool = getPool();
  ensureCapacity(pool);
  const session = new GrokSession(null);
  try {
    await session.ready();
  } catch (error) {
    session.stop();
    throw error;
  }
  const id = session.currentId();
  pool.sessions.set(id, session);
  return id;
}

export async function acquire(threadId: string | null) {
  const pool = getPool();
  const id = threadId ?? pool.liveId;
  if (id) {
    const existing = pool.sessions.get(id);
    if (existing && !existing.isDead()) {
      await existing.ready();
      return existing;
    }
    pool.sessions.delete(id);
    if (pool.liveId === id) pool.liveId = null;
  }

  ensureCapacity(pool);
  const session = new GrokSession(threadId);
  if (threadId) pool.sessions.set(threadId, session);
  try {
    await session.ready();
  } catch (error) {
    if (threadId) pool.sessions.delete(threadId);
    session.stop();
    throw error;
  }
  const actual = session.currentId();
  if (threadId && threadId !== actual) pool.sessions.delete(threadId);
  pool.sessions.set(actual, session);
  if (!threadId) pool.liveId = actual;
  return session;
}
