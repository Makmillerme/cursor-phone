import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

import type { SessionCommand } from "@/lib/chat-record";
import { localServerUrls, textOf } from "@/lib/local-url";
import { normalizeUpdate } from "@/lib/agent-shell-mirror";
import {
  openAgentPty,
  ptyKill,
  ptyOutput,
  ptyWaitForExit,
} from "@/lib/pty-hub";
import {
  bindAcpHandlers,
  ensureHost,
  hostCancel,
  hostFinishPrompt,
  hostRequest,
  hostRespond,
  hostRespondError,
  markMcpBound,
  sessionParams,
} from "@/lib/acp-host";
import { readRemoteTextAbsolute, writeRemoteTextAbsolute } from "@/lib/remote-fs";
import { grokActiveSessionsFile, requireWorkspace } from "@/lib/runtime-config";
import { snapshotTurnPaths } from "@/lib/turn-checkpoints";
import { mcpRosterText } from "@/lib/cursor-mcp-config";
import { guiChangeContext } from "@/lib/phone-change-log";
import { phonePromptText } from "@/lib/phone-pty-context";
import { readPhoneSettings } from "@/lib/phone-settings";
import { savePromptFiles, type PromptFile } from "@/lib/prompt-files";
import { rememberThread, renameThread, touchThread } from "@/lib/threads";
import { resolveWorkspace } from "@/lib/workspace";
import { requireWorkspaceTarget } from "@/lib/workspace-target";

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

export type AskOption = { id: string; label: string };
export type AskQuestion = {
  id: string;
  prompt: string;
  options: AskOption[];
  allowMultiple?: boolean;
};
export type PlanTodo = {
  id: string;
  content: string;
  status: "pending" | "in_progress" | "completed" | "cancelled" | string;
};
export type TaskRow = {
  id: string;
  description?: string;
  status?: string;
  prompt?: string;
};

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
      diff?: string;
    }
  | {
      type: "ask";
      requestId: number;
      toolCallId: string;
      title?: string;
      questions: AskQuestion[];
    }
  | {
      type: "plan";
      requestId: number;
      toolCallId: string;
      name?: string;
      overview?: string;
      plan: string;
      todos: PlanTodo[];
    }
  | {
      type: "permission";
      requestId: number;
      title?: string;
      options: { optionId: string; name?: string; kind?: string }[];
    }
  | { type: "todos"; todos: PlanTodo[]; merge?: boolean }
  | { type: "task"; tasks: TaskRow[] }
  | { type: "image"; description: string; src?: string; path?: string }
  | { type: "done" }
  | { type: "error"; message: string };

const FALLBACK_MODES: SessionMode[] = [
  { id: "agent", name: "Agent" },
  { id: "plan", name: "Plan" },
  { id: "debug", name: "Debug" },
  { id: "multitask", name: "Multitask" },
  { id: "ask", name: "Ask" },
];

// Modes that ACP does not expose: run as agent with an instruction prefix.
const VIRTUAL_HINTS: Record<string, string> = {
  debug:
    "[Режим Debug] Спочатку сформулюй гіпотези причини, додай діагностику/логи, перевір їх, і тільки потім виправляй першопричину.",
  multitask:
    "[Режим Multitask] Розбий завдання на незалежні підзадачі та виконуй їх паралельно, де це можливо (субагенти).",
};

function withVirtualModes(modes: SessionMode[]): SessionMode[] {
  const result = [...modes];
  for (const mode of FALLBACK_MODES) {
    if (!result.some((item) => item.id === mode.id)) result.push({ ...mode });
  }
  // Drop unknown ACP ids that are just duplicate Agent labels (same name, not in FALLBACK).
  const known = new Set(FALLBACK_MODES.map((mode) => mode.id));
  const cleaned = result.filter((mode, index, all) => {
    if (known.has(mode.id)) return true;
    const name = (mode.name || "").trim().toLowerCase();
    if (!name) return true;
    const conflict = all.some(
      (other, otherIndex) =>
        otherIndex !== index &&
        known.has(other.id) &&
        (other.name || other.id).trim().toLowerCase() === name,
    );
    return !conflict;
  });
  const order = FALLBACK_MODES.map((mode) => mode.id);
  return cleaned.sort((a, b) => {
    const left = order.indexOf(a.id);
    const right = order.indexOf(b.id);
    return (left === -1 ? 99 : left) - (right === -1 ? 99 : right);
  });
}

function activeSessionsFile() {
  return grokActiveSessionsFile();
}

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
    const parsed = JSON.parse(readFileSync(activeSessionsFile(), "utf8")) as unknown;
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

const MAX_SESSIONS = 3;

function bindPoolHandlers() {
  bindAcpHandlers(dispatchAcpClient, onAcpUpdate);
}

function onAcpUpdate(sessionId: string, update: Json) {
  const session = findSession(sessionId);
  session?.ingestUpdate(normalizeUpdate(update));
}

function findSession(sessionId: string) {
  const pool = getPool();
  for (const session of pool.sessions.values()) {
    if (session.matches(sessionId)) return session;
  }
  if (pool.liveId) return pool.sessions.get(pool.liveId) ?? null;
  return [...pool.sessions.values()].find((item) => !item.isDead()) ?? null;
}

async function dispatchAcpClient(id: number, method: string, params: Json) {
  const session = findSession(typeof params.sessionId === "string" ? params.sessionId : "");
  if (!session) {
    hostRespondError(id, "Немає сесії");
    return;
  }
  await session.dispatchClient(id, method, params);
}

function rekeySession(from: string, to: string) {
  const pool = getPool();
  const session = pool.sessions.get(from);
  if (!session) return;
  pool.sessions.delete(from);
  pool.sessions.set(to, session);
  if (pool.liveId === from) pool.liveId = to;
  void renameThread(from, to).catch(() => undefined);
}

class AgentSession {
  private listeners = new Set<(event: ChatEvent) => void>();
  private sessionId = "";
  private phoneId = "";
  private acpId = "";
  private starting: Promise<void> | null = null;
  private busy = false;
  private dead = false;
  private modes: SessionMode[] = FALLBACK_MODES.map((mode) => ({ ...mode }));
  private modeId = "agent";
  private configs: ConfigOption[] = [];
  private models: SessionModel[] = [];
  private commands: SessionCommand[] = [];
  private configValues: Record<string, string> = {};
  private toolSeq = 0;
  private forked = false;
  private checkpointTurnId: string | null = null;

  constructor(
    private readonly resumeId: string | null,
    private readonly fresh = false,
  ) {
    // Fresh + resumeId: keep the phone thread id, skip session/load (edit/resend reset).
    if (fresh) this.sessionId = resumeId ?? randomUUID();
    else if (resumeId) this.sessionId = resumeId;
    this.phoneId = this.sessionId;
  }

  ingestUpdate(update: Json) {
    this.handleUpdate(update);
  }

  acpKey() {
    return this.acpId || this.sessionId;
  }

  matches(id: string) {
    if (!id) return false;
    return this.sessionId === id || this.acpId === id || this.phoneId === id;
  }

  currentId() {
    return this.sessionId;
  }

  wasForked() {
    return this.forked;
  }

  /** True when this bind skipped session/load after edit/resend truncate. */
  wasReset() {
    return this.fresh && Boolean(this.resumeId);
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

  interrupt() {
    const id = this.acpKey();
    if (!id) return;
    hostCancel(id);
  }

  finishPrompt() {
    hostFinishPrompt();
  }

  stop() {
    this.dead = true;
    this.busy = false;
    this.interrupt();
    this.finishPrompt();
    this.listeners.clear();
  }

  async prompt(
    input: {
      text: string;
      images: PromptImage[];
      files?: PromptFile[];
      modeId?: string;
      config?: Record<string, string>;
      turnId?: string;
    },
    onEvent: (event: ChatEvent) => void,
  ) {
    if (this.busy) {
      throw new Error("Агент ще відповідає на попереднє повідомлення");
    }
    this.busy = true;
    this.checkpointTurnId =
      typeof input.turnId === "string" && /^[A-Za-z0-9_-]{8,80}$/.test(input.turnId.trim())
        ? input.turnId.trim()
        : null;
    this.listeners.add(onEvent);
    try {
      await this.ensure();
      onEvent({ type: "session", id: this.sessionId, forked: this.forked });
      const modeId = input.modeId?.trim() ?? "";
      const acpMode = VIRTUAL_HINTS[modeId] ? "agent" : modeId;
      if (acpMode && acpMode !== this.modeId) {
        await hostRequest("session/set_mode", { sessionId: this.acpKey(), modeId: acpMode });
        this.modeId = acpMode;
      }
      for (const [configId, value] of Object.entries(input.config ?? {})) {
        if (!this.configs.some((option) => option.id === configId)) continue;
        if (this.configValues[configId] === value) continue;
        try {
          const updated = await hostRequest("session/set_config_option", {
            sessionId: this.acpKey(),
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
      const extra = [mcpRosterText(), guiChangeContext(), VIRTUAL_HINTS[modeId]].filter(Boolean).join("\n\n");
      const promptText = phonePromptText(text, extra || undefined);
      if (promptText) blocks.push({ type: "text", text: promptText });
      for (const image of input.images) {
        blocks.push({ type: "image", mimeType: image.mimeType, data: image.data });
      }
      const saved = savePromptFiles(input.files ?? []);
      for (const file of saved) {
        blocks.push({
          type: "resource_link",
          uri: file.uri,
          name: file.name,
          mimeType: file.mimeType,
        });
      }
      if (saved.length > 0) {
        blocks.push({
          type: "text",
          text: `Attached files:\n${saved.map((file) => file.path).join("\n")}`,
        });
      }
      if (blocks.length === 0) throw new Error("Порожнє повідомлення");

      await rememberThread(this.sessionId, text || (saved.length ? "файл" : "фото"));
      await hostRequest(
        "session/prompt",
        {
          sessionId: this.acpKey(),
          prompt: blocks,
        },
        600_000,
      );
      onEvent({ type: "done" });
    } finally {
      this.listeners.delete(onEvent);
      this.busy = false;
      this.checkpointTurnId = null;
    }
  }

  async ready() {
    await this.ensure();
    return this.sessionId;
  }

  private async ensure() {
    if (this.acpId) return;
    if (!this.starting) {
      this.starting = this.bindSession().catch((error: unknown) => {
        this.starting = null;
        throw error;
      });
    }
    await this.starting;
  }

  private async bindSession() {
    bindPoolHandlers();
    await ensureHost();
    if (this.acpId) return;
    const localId = this.sessionId;
    if (this.resumeId && !this.fresh && !heldByOther(this.resumeId)) {
      const params = { ...sessionParams(), sessionId: this.resumeId };
      try {
        let loaded: Json;
        try {
          loaded = await hostRequest("session/load", params, 180_000);
        } catch (error) {
          if (isHeldError(error)) throw error;
          loaded = await hostRequest("session/resume", params, 180_000);
        }
        this.captureSetup(loaded);
        markMcpBound();
        this.acpId = this.resumeId;
        this.sessionId = this.resumeId;
        return;
      } catch (error) {
        if (!isHeldError(error)) throw error;
        this.forked = true;
      }
    } else if (this.resumeId && !this.fresh) {
      this.forked = true;
    }

    const created = await hostRequest("session/new", sessionParams(), 180_000);
    markMcpBound();
    this.captureSetup(created);
    const sessionId = created.sessionId;
    if (typeof sessionId !== "string" || sessionId.length === 0) {
      throw new Error("Агент не відкрив сесію");
    }
    this.acpId = sessionId;
    // Edit/resend reset: keep stable phone thread id; prompts use acpKey().
    if (this.fresh && this.resumeId) return;
    this.sessionId = sessionId;
    if (localId && localId !== sessionId) rekeySession(localId, sessionId);
  }

  private handleUpdate(update: Json) {
    if (update.sessionUpdate === "agent_message_chunk") {
      const content = update.content as { text?: string } | undefined;
      const text = content?.text ?? "";
      if (text) this.emit({ type: "text", text });
    } else if (update.sessionUpdate === "agent_thought_chunk") {
      const content = update.content as { text?: string } | undefined;
      const text = content?.text ?? "";
      if (text) this.emit({ type: "thought", text });
    } else if (update.sessionUpdate === "tool_call" || update.sessionUpdate === "tool_call_update" || update.sessionUpdate === "tool_call_content_chunk") {
      this.emit(this.readTool(update, update.sessionUpdate === "tool_call"));
    } else if (update.sessionUpdate === "current_mode_update") {
      const modeId = update.currentModeId;
      if (typeof modeId === "string" && modeId.length > 0) this.modeId = modeId;
    }
  }

  private toolPaths(update: Json) {
    const locations = Array.isArray(update.locations) ? update.locations : [];
    const fromLocations = locations.flatMap((location) => {
      if (!location || typeof location !== "object") return [];
      const row = location as { path?: unknown; uri?: unknown };
      if (typeof row.path === "string" && row.path.length > 0) return [row.path];
      if (typeof row.uri === "string" && row.uri.length > 0) return [row.uri];
      return [];
    });
    const found = [...fromLocations];
    const raw = update.rawInput;
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      for (const key of ["path", "file", "filePath", "target", "file_path"]) {
        const value = (raw as Record<string, unknown>)[key];
        if (typeof value === "string" && value.trim()) found.push(value.trim());
      }
    }
    const blob = textOf({
      title: update.title,
      content: update.content,
      rawInput: update.rawInput,
      rawOutput: update.rawOutput,
    });
    const planHit = blob.match(/(?:\/|\.cursor\/)[^\s\]'"`<>]+?\.plan\.md/i)?.[0];
    if (planHit) found.push(planHit);
    return [...new Set(found)];
  }

  private readTool(update: Json, initial = false): ChatEvent {
    const rawId = update.toolCallId;
    const id = typeof rawId === "string" && rawId.length > 0 ? rawId : `tool-${this.toolSeq++}`;
    const paths = this.toolPaths(update);
    const event: Extract<ChatEvent, { type: "tool" }> = { type: "tool", id, paths };
    if (typeof update.title === "string" && update.title.length > 0) event.title = update.title;
    if (typeof update.kind === "string" && update.kind.length > 0) event.kind = update.kind;
    if (typeof update.status === "string" && update.status.length > 0) event.status = update.status;
    const kind = event.kind ?? "";
    const status = event.status ?? "";
    const early =
      initial ||
      !status ||
      status === "pending" ||
      status === "in_progress" ||
      status === "running";
    if (
      this.checkpointTurnId &&
      paths.length > 0 &&
      early &&
      kind !== "read" &&
      kind !== "search" &&
      kind !== "think"
    ) {
      const threadKey = this.phoneId || this.sessionId;
      const turnId = this.checkpointTurnId;
      void snapshotTurnPaths(threadKey, turnId, paths).catch(() => undefined);
    }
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
    const blob = textOf({ content: update.content, rawOutput: update.rawOutput });
    // Require real unified/git diff — bare `---` matches shell logs and dumps Execute cards at chat bottom.
    if (/^diff --git /m.test(blob) || (/^@@[- ]/m.test(blob) && /^\+\+\+ /m.test(blob))) {
      event.diff = blob.slice(0, 20000);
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
    this.modes = withVirtualModes(next);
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

  async dispatchClient(id: number, method: string, params: Json) {
    if (method === "cursor/ask_question") {
      const questions = Array.isArray(params.questions)
        ? (params.questions as AskQuestion[]).filter((q) => q && typeof q.id === "string")
        : [];
      this.emit({
        type: "ask",
        requestId: id,
        toolCallId: typeof params.toolCallId === "string" ? params.toolCallId : "",
        title: typeof params.title === "string" ? params.title : undefined,
        questions,
      });
      return;
    }

    if (method === "cursor/create_plan") {
      const todos = Array.isArray(params.todos) ? (params.todos as PlanTodo[]) : [];
      this.emit({
        type: "plan",
        requestId: id,
        toolCallId: typeof params.toolCallId === "string" ? params.toolCallId : "",
        name: typeof params.name === "string" ? params.name : undefined,
        overview: typeof params.overview === "string" ? params.overview : undefined,
        plan: typeof params.plan === "string" ? params.plan : "",
        todos,
      });
      return;
    }

    if (method === "cursor/update_todos") {
      const todos = Array.isArray(params.todos) ? (params.todos as PlanTodo[]) : [];
      this.emit({ type: "todos", todos, merge: Boolean(params.merge) });
      hostRespond(id, { outcome: { outcome: "accepted", todos } });
      return;
    }

    if (method === "cursor/task") {
      const tasks: TaskRow[] = [];
      if (Array.isArray(params.tasks)) {
        for (const item of params.tasks) {
          if (!item || typeof item !== "object") continue;
          const row = item as TaskRow;
          if (typeof row.id === "string") tasks.push(row);
        }
      } else if (typeof params.toolCallId === "string") {
        tasks.push({
          id: params.toolCallId,
          description: typeof params.description === "string" ? params.description : undefined,
          status: typeof params.status === "string" ? params.status : undefined,
          prompt: typeof params.prompt === "string" ? params.prompt : undefined,
        });
      }
      this.emit({ type: "task", tasks });
      hostRespond(id, {});
      return;
    }

    if (method === "cursor/generate_image") {
      const description = typeof params.description === "string" ? params.description : "";
      const filePath = typeof params.filePath === "string" ? params.filePath : undefined;
      let src: string | undefined;
      if (filePath) {
        try {
          const buf = await readFile(path.resolve(filePath));
          const ext = path.extname(filePath).toLowerCase();
          const mime =
            ext === ".png"
              ? "image/png"
              : ext === ".webp"
                ? "image/webp"
                : ext === ".gif"
                  ? "image/gif"
                  : "image/jpeg";
          src = `data:${mime};base64,${buf.toString("base64")}`;
        } catch {
          src = undefined;
        }
      }
      this.emit({ type: "image", description, src, path: filePath });
      hostRespond(id, {});
      return;
    }

    if (method === "session/request_permission") {
      const options = (params.options as { optionId?: string; name?: string; kind?: string }[] | undefined) ?? [];
      const normalized = options
        .filter((option) => typeof option.optionId === "string")
        .map((option) => ({
          optionId: option.optionId!,
          name: option.name,
          kind: option.kind,
        }));
      const yolo = readPhoneSettings().yoloMode;
      if (yolo) {
        const allow =
          normalized.find((option) => option.kind?.startsWith("allow")) ??
          normalized.find((option) => /allow/i.test(option.optionId));
        hostRespond(id, {
          outcome: {
            outcome: "selected",
            optionId: allow?.optionId ?? "allow-once",
          },
        });
        return;
      }
      this.emit({
        type: "permission",
        requestId: id,
        title: typeof params.title === "string" ? params.title : undefined,
        options: normalized,
      });
      return;
    }

    if (method === "fs/read_text_file") {
      const requested = typeof params.path === "string" ? params.path : "";
      const workspace = requireWorkspaceTarget();
      if (workspace.kind === "ssh") {
        const absolute = requested.startsWith("/")
          ? requested
          : path.posix.resolve(workspace.cwd, requested);
        const content = await readRemoteTextAbsolute(workspace, absolute);
        hostRespond(id, { content });
        return;
      }
      const relative = path.relative(requireWorkspace(), path.resolve(requested));
      const file = await resolveWorkspace(relative);
      const content = await readFile(file.absolute, "utf8");
      hostRespond(id, { content });
      return;
    }

    if (method === "fs/write_text_file") {
      const requested = typeof params.path === "string" ? params.path : "";
      const content = typeof params.content === "string" ? params.content : "";
      const workspace = requireWorkspaceTarget();
      if (workspace.kind === "ssh") {
        const absolute = requested.startsWith("/")
          ? requested
          : path.posix.resolve(workspace.cwd, requested);
        await writeRemoteTextAbsolute(workspace, absolute, content);
        hostRespond(id, {});
        return;
      }
      const relative = path.relative(requireWorkspace(), path.resolve(requested));
      const file = await resolveWorkspace(relative);
      mkdirSync(path.dirname(file.absolute), { recursive: true });
      writeFileSync(file.absolute, content, "utf8");
      hostRespond(id, {});
      return;
    }

    if (method === "terminal/create") {
      const command = typeof params.command === "string" ? params.command : "";
      const args = Array.isArray(params.args)
        ? params.args.filter((item): item is string => typeof item === "string")
        : [];
      const env = Array.isArray(params.env)
        ? params.env.flatMap((item) => {
            if (!item || typeof item !== "object") return [];
            const row = item as { name?: unknown; value?: unknown };
            if (typeof row.name !== "string") return [];
            return [{ name: row.name, value: typeof row.value === "string" ? row.value : "" }];
          })
        : [];
      const cwd = typeof params.cwd === "string" ? params.cwd : null;
      const limit = typeof params.outputByteLimit === "number" ? params.outputByteLimit : null;
      const terminalId = openAgentPty({ command, args, cwd, env, outputByteLimit: limit });
      hostRespond(id, { terminalId });
      return;
    }

    if (method === "terminal/output") {
      const terminalId = typeof params.terminalId === "string" ? params.terminalId : "";
      const result = ptyOutput(terminalId);
      hostRespond(id, result);
      return;
    }

    if (method === "terminal/wait_for_exit") {
      const terminalId = typeof params.terminalId === "string" ? params.terminalId : "";
      const status = await ptyWaitForExit(terminalId);
      hostRespond(id, status);
      return;
    }

    if (method === "terminal/kill") {
      const terminalId = typeof params.terminalId === "string" ? params.terminalId : "";
      ptyKill(terminalId);
      hostRespond(id, {});
      return;
    }

    if (method === "terminal/release") {
      hostRespond(id, {});
      return;
    }

    hostRespondError(id, `Unsupported method: ${method}`);
  }

}

type Pool = {
  sessions: Map<string, AgentSession>;
  liveId: string | null;
};

const globalPool = globalThis as unknown as { cursorPhoneAgentPool?: Pool };

function getPool() {
  if (!globalPool.cursorPhoneAgentPool) {
    globalPool.cursorPhoneAgentPool = { sessions: new Map(), liveId: null };
  }
  return globalPool.cursorPhoneAgentPool;
}

function evictIdleSessions(pool: Pool) {
  for (const [id, session] of pool.sessions) {
    if (session.isDead() || !session.isBusy()) {
      session.stop();
      pool.sessions.delete(id);
      if (pool.liveId === id) pool.liveId = null;
    }
  }
}

function ensureCapacity(pool: Pool) {
  if (pool.sessions.size < MAX_SESSIONS) return;
  evictIdleSessions(pool);
  if (pool.sessions.size < MAX_SESSIONS) return;
  throw new Error("Зараз уже три треди пишуть. Зачекай, поки один звільниться.");
}

export function respondClientRequest(requestId: number, result: Json) {
  if (!Number.isFinite(requestId)) throw new Error("Невірний requestId");
  hostRespond(requestId, result);
}

export async function interruptSession(threadId: string | null) {
  const pool = getPool();
  const id = threadId ?? pool.liveId;
  if (!id) return;
  const session = pool.sessions.get(id) ?? findSession(id);
  if (!session) return;
  session.interrupt();
  const started = Date.now();
  while (session.isBusy() && Date.now() - started < 10_000) {
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  if (session.isBusy()) session.finishPrompt();
}

export function stopAllSessions() {
  const pool = getPool();
  for (const [id, session] of pool.sessions) {
    session.stop();
    pool.sessions.delete(id);
  }
  pool.liveId = null;
}

export function dropSession(id: string) {
  const pool = getPool();
  const session = pool.sessions.get(id);
  if (!session) return;
  session.stop();
  pool.sessions.delete(id);
  if (pool.liveId === id) pool.liveId = null;
}

/** After edit/resend truncate: next acquire must session/new, not session/load. */
const resetThreadIds = new Set<string>();

export function markThreadSessionReset(id: string) {
  if (id) resetThreadIds.add(id);
}

export async function createThread() {
  const pool = getPool();
  evictIdleSessions(pool);
  ensureCapacity(pool);
  const session = new AgentSession(null, true);
  const id = session.currentId();
  pool.sessions.set(id, session);
  bindPoolHandlers();
  await touchThread(id).catch(() => undefined);
  void ensureHost().catch(() => undefined);
  return id;
}

export async function warmHost() {
  bindPoolHandlers();
  await ensureHost();
}

export async function acquire(threadId: string | null) {
  bindPoolHandlers();
  const pool = getPool();
  // Client draft id "live" is not a real ACP session — treat as new.
  const requested = threadId && threadId !== "live" ? threadId : null;
  const id = requested ?? pool.liveId;
  if (id) {
    const existing = pool.sessions.get(id);
    if (existing && !existing.isDead()) return existing;
    pool.sessions.delete(id);
    if (pool.liveId === id) pool.liveId = null;
  }

  ensureCapacity(pool);
  const reset = Boolean(requested && resetThreadIds.has(requested));
  if (requested && reset) resetThreadIds.delete(requested);
  const session = new AgentSession(requested, reset);
  if (requested) {
    pool.sessions.set(requested, session);
    return session;
  }
  await session.ready();
  const actual = session.currentId();
  pool.sessions.set(actual, session);
  pool.liveId = actual;
  return session;
}
