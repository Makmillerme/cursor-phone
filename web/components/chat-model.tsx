"use client";

import { createContext, startTransition, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n-provider";
import { prepareAttachment, type PreparedPhoto } from "@/components/photos";
import { openInBrowser } from "@/lib/browser-open";
import { logClientError } from "@/lib/client-log";
import { clearComposerDraft, hydrateComposerDraft, readComposerDraft, writeComposerDraft } from "@/lib/composer-draft";
import {
  flushWorkspacePrefsSync,
  hydrateWorkspacePrefs,
  persistLastModeId,
  persistLastModelPrefs,
  persistLastThreadId,
  readLastModelPrefsLocal,
  readLastModeIdLocal,
  readLastThreadIdLocal,
  type LastModelPrefs,
} from "@/lib/workspace-prefs";
import { findCatalogCommands } from "@/lib/composer-tokens";
import { extractPlanPathFromText, isPlanMarkdownPath, parsePlanMarkdown } from "@/lib/plan-parse";
import {
  appendNotice,
  appendText,
  appendThought,
  appendImageStep,
  finalizeToolParts,
  legacyFromParts,
  looksLikeSummarization,
  partsFromLegacy,
  upsertTool,
  type AssistantPart,
} from "@/lib/assistant-parts";
import type { SessionCommand, TranscriptMessage } from "@/lib/chat-record";
import { explicitPage } from "@/lib/local-url";
import type { Catalog } from "@/lib/model-catalog";
import type { MessageKey } from "@/lib/i18n";
import {
  groupModelCatalog,
  isFamilyHidden,
  modelNameKey,
  parseModelId,
  preferredEffort,
  resolveVariantId,
  type ModelVariant,
} from "@/lib/model-variant";
import {
  loadSettings,
  loadThreads,
  peekSettings,
  renameCachedThread,
  subscribeSettings,
  upsertThread,
} from "@/lib/sheet-data";

function normalizeToolKind(kind: string | undefined, title: string | undefined) {
  const rawKind = (kind || "").trim();
  const rawTitle = (title || "").trim();
  if (
    /^(execute|shell|bash|command|terminal|powershell|pwsh|run_terminal_cmd|run_command|run-terminal-cmd)$/i.test(
      rawKind,
    )
  ) {
    return "shell";
  }
  if (
    /^Execute/i.test(rawTitle) ||
    /^Shell/i.test(rawTitle) ||
    /execute_shell_command/i.test(rawTitle) ||
    /run_terminal_cmd/i.test(rawTitle) ||
    /run_command/i.test(rawTitle) ||
    /serena.*shell/i.test(rawTitle) ||
    /agent shell/i.test(rawTitle)
  ) {
    return "shell";
  }
  return rawKind || "other";
}

type Assistant = {
  id: string;
  role: "assistant";
  text: string;
  thought: string;
  steps: ChatStep[];
  parts: AssistantPart[];
  pending: boolean;
  startedAt?: number;
  endedAt?: number;
};

function withParts(message: Assistant, parts: AssistantPart[]): Assistant {
  const legacy = legacyFromParts(parts);
  return {
    ...message,
    parts,
    text: legacy.text,
    thought: legacy.thought,
    steps: legacy.steps,
  };
}

function patchAssistant(
  messages: ChatMessage[],
  assistantId: string,
  update: (message: Assistant) => Assistant,
): ChatMessage[] {
  return messages.map((message) => {
    if (message.id !== assistantId || message.role !== "assistant") return message;
    return update(message);
  });
}

type UserMessage = { id: string; role: "user"; text: string; images: string[]; files: string[]; startedAt?: number };

export type ChatMessage = Assistant | UserMessage;

export type ChatMode = { id: string; name: string };

export type ChatConfig = {
  id: string;
  name: string;
  currentValue: string;
  options: { value: string; name: string }[];
};

export type ChatModelInfo = { id: string; name: string; context: number | null };

export type ChatStep = {
  id: string;
  title: string;
  kind: string;
  status: string;
  paths: string[];
  urls?: string[];
  diff?: string;
};

export type AcpAskPrompt = {
  requestId: number;
  title?: string;
  questions: { id: string; prompt: string; options: { id: string; label: string }[]; allowMultiple?: boolean }[];
};

export type AcpPlanPrompt = {
  requestId: number;
  name?: string;
  overview?: string;
  plan: string;
  todos: { id: string; content: string; status: string }[];
  relative?: string | null;
  planUri?: string | null;
  /** Message id after which the card sits in chat chronology (desktop/CLI parity). */
  afterMessageId?: string | null;
  /** After Build: keep preview/View, hide Build; freeze chronology. */
  built?: boolean;
};

export type AcpPermissionPrompt = {
  requestId: number;
  title?: string;
  options: { optionId: string; name?: string; kind?: string }[];
};

export type AcpTodo = { id: string; content: string; status: string };
export type AcpTask = { id: string; description?: string; status?: string; prompt?: string };

const FALLBACK_MODES: ChatMode[] = [
  { id: "agent", name: "Agent" },
  { id: "plan", name: "Plan" },
  { id: "debug", name: "Debug" },
  { id: "multitask", name: "Multitask" },
  { id: "ask", name: "Ask" },
];

type ThreadView = {
  messages: ChatMessage[];
  draft: string;
  photos: PreparedPhoto[];
  modeId: string;
  modes: ChatMode[];
  configs: ChatConfig[];
  models: ChatModelInfo[];
  commands: SessionCommand[];
  command: string | null;
  config: Record<string, string>;
  busy: boolean;
  queue: QueuedPrompt[];
  /** Bumped on edit/resend truncate so mergeReplay will not restore the cut tail. */
  messagesRevision?: number;
  /** Older transcript turns exist beyond the open tail. */
  hasMoreOlder?: boolean;
  /** Server updatedAt from last successful hydrate. */
  hydratedUpdatedAt?: string;
};

export type QueuedPrompt = {
  id: string;
  text: string;
  photos: PreparedPhoto[];
  modeId: string;
  config: Record<string, string>;
  skill?: string;
};

type ChatEvent =
  | { type: "session"; id: string; forked?: boolean }
  | {
      type: "modes";
      current: string;
      modes: ChatMode[];
      configs?: ChatConfig[];
      models?: ChatModelInfo[];
      commands?: SessionCommand[];
    }
  | { type: "text"; text: string }
  | { type: "thought"; text: string }
  | { type: "tool"; id: string; title?: string; kind?: string; status?: string; paths: string[]; urls?: string[]; diff?: string }
  | { type: "ask"; requestId: number; toolCallId: string; title?: string; questions: AcpAskPrompt["questions"] }
  | { type: "plan"; requestId: number; toolCallId: string; name?: string; overview?: string; plan: string; todos: AcpTodo[] }
  | { type: "permission"; requestId: number; title?: string; options: AcpPermissionPrompt["options"] }
  | { type: "todos"; todos: AcpTodo[]; merge?: boolean }
  | { type: "task"; tasks: AcpTask[] }
  | { type: "image"; description: string; src?: string; path?: string }
  | { type: "done" }
  | { type: "error"; message: string };

type ChatModel = {
  activeId: string;
  messages: ChatMessage[];
  draft: string;
  photos: PreparedPhoto[];
  modeId: string;
  modes: ChatMode[];
  configs: ChatConfig[];
  models: ChatModelInfo[];
  commands: SessionCommand[];
  command: string | null;
  config: Record<string, string>;
  busy: boolean;
  busyIds: string[];
  setDraft: (value: string) => void;
  setMode: (id: string) => void;
  setCommand: (name: string | null) => void;
  setConfig: (id: string, value: string) => void;
  /** Rebuild model/effort/fast picker for an isolated config (edit composer). */
  pickConfig: (config: Record<string, string>) => {
    configs: ChatConfig[];
    models: ChatModelInfo[];
    config: Record<string, string>;
  };
  loadOptions: () => Promise<void>;
  addPhotos: (files: FileList) => void;
  removePhoto: (id: string) => void;
  insert: (path: string) => void;
  setDraftCaret: (pos: number) => void;
  send: () => void;
  /** Accept plan UX: switch to agent and start implementing. */
  buildPlan: (input?: { path?: string | null }) => void;
  stop: () => void;
  editAndResend: (messageId: string, input: {
    text: string;
    photos: PreparedPhoto[];
    modeId: string;
    config: Record<string, string>;
    skill?: string;
  }) => void;
  queue: QueuedPrompt[];
  sendNow: (id: string) => void;
  removeQueued: (id: string) => void;
  openThread: (id: string, prompts: string[], replay?: TranscriptMessage[]) => void;
  createThread: () => Promise<void>;
  removeThread: (id: string) => Promise<void>;
  hydrateActive: (opts?: { full?: boolean; force?: boolean }) => Promise<void>;
  hasMoreOlder: boolean;
  loadEarlierMessages: () => Promise<void>;
  askPrompt: AcpAskPrompt | null;
  planPrompt: AcpPlanPrompt | null;
  permissionPrompt: AcpPermissionPrompt | null;
  todos: AcpTodo[];
  tasks: AcpTask[];
  clearAsk: () => void;
  clearPlan: () => void;
  clearPermission: () => void;
};

const LIVE = "live";

async function workspaceThreadKey() {
  try {
    const response = await fetch("/api/workspace", { cache: "no-store" });
    const body = (await response.json()) as { workspace?: string | null; label?: string | null };
    return body.workspace || body.label || "default";
  } catch {
    return "default";
  }
}

function readLastModelPrefs(workspace: string): LastModelPrefs {
  return readLastModelPrefsLocal(workspace);
}

function writeLastModelPrefs(workspace: string, config: Record<string, string>, threadId?: string) {
  persistLastModelPrefs(workspace, config, threadId);
}

function readLastThreadId(workspace: string) {
  return readLastThreadIdLocal(workspace);
}

function writeLastThreadId(workspace: string, id: string) {
  persistLastThreadId(workspace, id);
}

function writeLastModeId(workspace: string, modeId: string, threadId?: string) {
  persistLastModeId(workspace, modeId, threadId);
}

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string;

function pickerFromCatalog(
  catalog: Catalog,
  t: Translate,
  config: Record<string, string>,
  acpModel = "",
) {
  const raw = config.model || acpModel || catalog.model;
  const parsed = parseModelId(raw);
  const family =
    (catalog.models.some((item) => item.id === parsed.family) ? parsed.family : "") ||
    (catalog.models.some((item) => item.id === raw) ? raw : "") ||
    catalog.model;
  const isAutoFamily = family === "auto" || family === "default";
  let effortOptions = isAutoFamily ? [] : [...(catalog.efforts[family] ?? [])];
  if (effortOptions.length === 0) {
    // Auto / models without parsed variant slugs: still show a reasoning ladder in the picker.
    const pooled = new Map<string, string>();
    for (const rows of Object.values(catalog.efforts)) {
      for (const row of rows) pooled.set(row.value, row.name);
    }
    if (pooled.size === 0) {
      for (const value of ["low", "medium", "high", "xhigh"]) pooled.set(value, value);
    }
    effortOptions = [...pooled.entries()].map(([value, name]) => ({ value, name }));
  }
  const requested = config.reasoning_effort || parsed.effort || "";
  const effort = effortOptions.some((item) => item.value === requested)
    ? requested
    : preferredEffort(effortOptions.map((item) => item.value));
  const canFast = !isAutoFamily && catalog.fastModels.includes(family);
  const fast = canFast && (config.fast === "true" || (!config.fast && parsed.fast)) ? "true" : "false";
  const configs: ChatConfig[] = [
    {
      id: "model",
      name: t("composer.model"),
      currentValue: family,
      options: catalog.models.map((item) => ({ value: item.id, name: item.name })),
    },
  ];
  if (effortOptions.length > 0) {
    configs.push({
      id: "reasoning_effort",
      name: t("composer.effort"),
      currentValue: effort,
      options: effortOptions,
    });
  }
  if (canFast) {
    configs.push({
      id: "fast",
      name: t("composer.fast"),
      currentValue: fast,
      options: [
        { value: "false", name: t("composer.normal") },
        { value: "true", name: t("composer.fast") },
      ],
    });
  }
  return {
    configs,
    models: catalog.models,
    config: { ...config, model: family, reasoning_effort: effort, fast },
  };
}

function resolvePrefModel(catalog: Catalog, prefsModel: string | undefined) {
  const raw = prefsModel?.trim() || "";
  if (!raw) return "";
  if (catalog.models.some((item) => item.id === raw)) return raw;
  // Auto is `default` in CLI catalog, sometimes `auto`.
  if (raw === "auto" || raw === "default") {
    const hit = catalog.models.find((item) => item.id === "default" || item.id === "auto");
    return hit?.id || "";
  }
  // Alias families collapsed by groupModelCatalog (cursor-grok-4.6 ↔ grok-4.6).
  const key = modelNameKey(raw);
  const byName = catalog.models.find((item) => modelNameKey(item.id) === key || modelNameKey(item.name) === key);
  return byName?.id || "";
}

/** Seed model/effort/fast from workspace last-model prefs (DB/LS). */
function seedConfigFromPrefs(
  config: Record<string, string>,
  catalog: Catalog | null,
  prefs: LastModelPrefs,
  force = false,
): Record<string, string> {
  const seeded = { ...config };
  if (!catalog) {
    if ((force || !seeded.model?.trim()) && prefs.model) {
      seeded.model = prefs.model;
      if (prefs.reasoning_effort) seeded.reasoning_effort = prefs.reasoning_effort;
      if (prefs.fast) seeded.fast = prefs.fast;
    }
    return seeded;
  }
  const prefModel = resolvePrefModel(catalog, prefs.model);
  const empty = !seeded.model?.trim();
  if (prefModel && (force || empty)) {
    seeded.model = prefModel;
    if (prefs.reasoning_effort) seeded.reasoning_effort = prefs.reasoning_effort;
    if (prefs.fast) seeded.fast = prefs.fast;
  } else {
    if (!seeded.reasoning_effort?.trim() && prefs.reasoning_effort) {
      seeded.reasoning_effort = prefs.reasoning_effort;
    }
    if (!seeded.fast?.trim() && prefs.fast) seeded.fast = prefs.fast;
  }
  return seeded;
}

function applyCatalog(
  thread: ThreadView,
  catalog: Catalog,
  t: Translate,
  prefs: LastModelPrefs = {},
  forcePrefs = false,
): ThreadView {
  const acpModel = thread.configs.find((item) => item.id === "model")?.currentValue ?? "";
  const seeded = seedConfigFromPrefs(thread.config, catalog, prefs, forcePrefs);
  const next = pickerFromCatalog(catalog, t, seeded, seeded.model || acpModel);
  return { ...thread, models: next.models, configs: next.configs, config: next.config };
}

function acpConfig(config: Record<string, string>, catalog: Catalog | null) {
  if (!catalog) return config;
  return {
    ...config,
    model: resolveVariantId(
      catalog.variants,
      config.model,
      config.reasoning_effort ?? "",
      config.fast === "true",
    ),
  };
}

function isAlwaysVisibleModel(id: string) {
  return id === "auto" || id === "default";
}

function withVisibleModels(
  configs: ChatConfig[],
  models: ChatModelInfo[],
  config: Record<string, string>,
  hidden: string[],
  variants: ModelVariant[] = [],
) {
  const hideFamily = (id: string) =>
    !isAlwaysVisibleModel(id) && isFamilyHidden(id, hidden, variants);
  const visibleModels = models.filter((item) => !hideFamily(item.id));
  const allowed = new Set(visibleModels.map((item) => item.id));
  const nextConfigs = configs.map((option) => {
    if (option.id !== "model") return option;
    const options = option.options.filter((item) => {
      if (isAlwaysVisibleModel(item.value)) return true;
      if (hideFamily(item.value)) return false;
      if (allowed.size === 0) return !hideFamily(parseModelId(item.value).family);
      return allowed.has(item.value) || allowed.has(parseModelId(item.value).family);
    });
    let currentValue = option.currentValue;
    const family = currentValue ? parseModelId(currentValue).family : "";
    if (currentValue && options.some((item) => item.value === family)) currentValue = family;
    else if (currentValue && !options.some((item) => item.value === currentValue)) {
      currentValue =
        options.find((item) => isAlwaysVisibleModel(item.value))?.value ??
        options[0]?.value ??
        currentValue;
    }
    return { ...option, options, currentValue };
  });
  const model = nextConfigs.find((option) => option.id === "model");
  const nextConfig = { ...config };
  if (model && nextConfig.model) {
    const family = parseModelId(nextConfig.model).family;
    if (model.options.some((item) => item.value === family)) nextConfig.model = family;
    else if (!model.options.some((item) => item.value === nextConfig.model)) {
      nextConfig.model = model.currentValue;
    }
  }
  return { configs: nextConfigs, models: visibleModels, config: nextConfig };
}

const ChatContext = createContext<ChatModel | null>(null);

function messageFrom(row: TranscriptMessage): ChatMessage {
  if (row.role === "user") {
    const stable =
      typeof row.id === "string" && row.id.trim().length > 0 ? row.id.trim() : crypto.randomUUID();
    const startedAt =
      "startedAt" in row && typeof row.startedAt === "number" ? row.startedAt : undefined;
    return {
      id: stable,
      role: "user",
      text: row.text,
      images: Array.isArray(row.images) ? row.images.filter((v) => typeof v === "string") : [],
      files: Array.isArray(row.files) ? row.files.filter((v) => typeof v === "string") : [],
      ...(startedAt !== undefined ? { startedAt } : {}),
    };
  }
  const parts = finalizeToolParts(
    partsFromLegacy({
      text: row.text,
      thought: row.thought,
      steps: row.steps,
      parts: row.parts,
    }),
    "completed",
  );
  const legacy = legacyFromParts(parts);
  return {
    id: (typeof row.turnId === "string" && row.turnId) || crypto.randomUUID(),
    role: "assistant",
    text: legacy.text,
    thought: legacy.thought,
    steps: legacy.steps,
    parts,
    pending: false,
    ...(typeof row.startedAt === "number" ? { startedAt: row.startedAt } : {}),
    ...(typeof row.endedAt === "number" ? { endedAt: row.endedAt } : {}),
  };
}

function emptyThread(prompts: string[] = [], replay: TranscriptMessage[] = []): ThreadView {
  return {
    messages: replay.length > 0 ? replay.map(messageFrom) : prompts.map((text) => messageFrom({ role: "user", text })),
    draft: "",
    photos: [],
    modeId: "agent",
    modes: FALLBACK_MODES,
    configs: [],
    models: [],
    commands: [],
    command: null,
    config: {},
    busy: false,
    queue: [],
  };
}

export function ChatProvider({ children, autoNew = false }: { children: ReactNode; autoNew?: boolean }) {
  const { t } = useI18n();
  const autoNewDone = useRef(false);
  const [activeId, setActiveId] = useState(LIVE);
  const recentIdsRef = useRef<string[]>([]);
  const [threads, setThreads] = useState<Record<string, ThreadView>>({
    [LIVE]: emptyThread(),
  });
  const [askPrompt, setAskPrompt] = useState<AcpAskPrompt | null>(null);
  const [planPrompt, setPlanPrompt] = useState<AcpPlanPrompt | null>(null);
  const [permissionPrompt, setPermissionPrompt] = useState<AcpPermissionPrompt | null>(null);
  const [todos, setTodos] = useState<AcpTodo[]>([]);
  const [tasks, setTasks] = useState<AcpTask[]>([]);
  const activeRef = useRef(LIVE);
  const busyRef = useRef(new Set<string>());
  const workspaceKeyRef = useRef("default");
  const draftRef = useRef("");
  const draftCaretRef = useRef<number | null>(null);
  const draftTimerRef = useRef<number | null>(null);
  const threadsRef = useRef(threads);
  threadsRef.current = threads;
  const planAfterMessageId = () =>
    threadsRef.current[activeRef.current]?.messages.at(-1)?.id ?? null;

  /** Merge plan card updates: freeze chronology anchor + built so Build work stays below. */
  function mergePlanPrompt(next: AcpPlanPrompt) {
    setPlanPrompt((current) => {
      if (!current) {
        return {
          ...next,
          afterMessageId: next.afterMessageId ?? planAfterMessageId(),
          built: Boolean(next.built),
        };
      }
      return {
        ...current,
        ...next,
        afterMessageId: current.afterMessageId ?? next.afterMessageId ?? planAfterMessageId(),
        built: Boolean(current.built || next.built),
      };
    });
  }
  const abortRef = useRef(new Map<string, AbortController>());
  const haltRef = useRef(new Set<string>());
  const jumpRef = useRef(new Map<string, QueuedPrompt>());
  const pendingEditRef = useRef<{
    origin: string;
    messageId: string;
    text: string;
    photos: PreparedPhoto[];
    modeId: string;
    config: Record<string, string>;
    skill?: string;
  } | null>(null);
  const catalogRef = useRef<Catalog | null>(null);
  const prefsRef = useRef<LastModelPrefs>({});
  activeRef.current = activeId;

  useEffect(() => {
    void workspaceThreadKey().then((workspace) => {
      workspaceKeyRef.current = workspace;
      const id = activeRef.current;
      const saved = readComposerDraft(workspace, id);
      if (!saved) return;
      if (!draftRef.current.trim()) draftRef.current = saved;
      setThreads((current) => {
        const thread = current[id];
        if (!thread || thread.draft.trim()) return current;
        return { ...current, [id]: { ...thread, draft: saved } };
      });
    });
  }, []);

  useEffect(() => {
    const flush = () => {
      if (draftTimerRef.current) {
        window.clearTimeout(draftTimerRef.current);
        draftTimerRef.current = null;
      }
      writeComposerDraft(workspaceKeyRef.current, activeRef.current, draftRef.current);
      flushWorkspacePrefsSync();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      flush();
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const commandsRef = useRef<SessionCommand[]>([]);

  function commandKey(item: SessionCommand) {
    return item.id || `${item.source || "session"}:${item.name}`;
  }

  function mergeCommands(base: SessionCommand[], extra: SessionCommand[]) {
    const map = new Map<string, SessionCommand>();
    const put = (item: SessionCommand) => {
      const prev = map.get(item.name);
      const source = item.source || prev?.source || "session";
      map.set(item.name, {
        id: prev?.id || item.id || `${source}:${item.name}`,
        name: item.name,
        description: item.description || prev?.description || "",
        hint: item.hint || prev?.hint || "",
        source,
        path: item.path || prev?.path || "",
      });
    };
    for (const item of base) put(item);
    for (const item of extra) put(item);
    return [...map.values()];
  }

  function fresh(prompts: string[] = [], replay: TranscriptMessage[] = []) {
    const thread = emptyThread(prompts, replay);
    const withCatalog = catalogRef.current
      ? applyCatalog(thread, catalogRef.current, t, prefsRef.current, true)
      : thread;
    return commandsRef.current.length > 0
      ? { ...withCatalog, commands: commandsRef.current }
      : withCatalog;
  }

  function patch(id: string, update: (thread: ThreadView) => ThreadView) {
    setThreads((current) => {
      const thread = current[id];
      if (!thread) return current;
      return { ...current, [id]: update(thread) };
    });
  }

  function wipeDraftPersist(id: string) {
    if (draftTimerRef.current) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    clearComposerDraft(workspaceKeyRef.current, id);
    if (id === activeRef.current) draftRef.current = "";
  }

  function setDraft(value: string) {
    const id = activeRef.current;
    // Keep send()/persist in sync even while React defers the tree update.
    draftRef.current = value;
    startTransition(() => {
      patch(id, (thread) => (thread.draft === value ? thread : { ...thread, draft: value }));
    });
    // Sync persist — debounce lost drafts on leave/kill before the timer fired.
    if (draftTimerRef.current) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    writeComposerDraft(workspaceKeyRef.current, id, value);
  }

  function setMode(id: string) {
    const threadId = activeRef.current;
    patch(threadId, (thread) => ({ ...thread, modeId: id }));
    void workspaceThreadKey().then((workspace) => writeLastModeId(workspace, id, threadId === LIVE ? undefined : threadId));
  }

  function setCommand(name: string | null) {
    patch(activeRef.current, (thread) => ({ ...thread, command: name }));
  }

  function setConfig(id: string, value: string) {
    let saved: Record<string, string> | null = null;
    patch(activeRef.current, (thread) => {
      const config = { ...thread.config, [id]: value };
      const catalog = catalogRef.current;
      if (!catalog) {
        saved = config;
        return { ...thread, config };
      }
      const next = pickerFromCatalog(catalog, t, config);
      saved = next.config;
      return { ...thread, config: next.config, configs: next.configs, models: next.models };
    });
    if (saved && (id === "model" || id === "reasoning_effort" || id === "fast")) {
      const snapshot: Record<string, string> = saved;
      prefsRef.current = {
        model: snapshot.model,
        reasoning_effort: snapshot.reasoning_effort,
        fast: snapshot.fast,
      };
      const threadId = activeRef.current;
      void workspaceThreadKey().then((workspace) =>
        writeLastModelPrefs(workspace, snapshot, threadId === LIVE ? undefined : threadId),
      );
    }
  }

  function pickConfig(config: Record<string, string>) {
    const catalog = catalogRef.current;
    const thread = threads[activeRef.current] ?? emptyThread();
    if (!catalog) {
      return withVisibleModels(
        thread.configs,
        thread.models,
        { ...thread.config, ...config },
        hiddenModels,
        [],
      );
    }
    const next = pickerFromCatalog(catalog, t, config);
    return withVisibleModels(
      next.configs,
      next.models,
      next.config,
      hiddenModels,
      catalog.variants,
    );
  }

  function withSetup(
    thread: ThreadView,
    setup: { modes?: ChatMode[]; configs?: ChatConfig[]; models?: ChatModelInfo[]; commands?: SessionCommand[] },
  ): ThreadView {
    const commands =
      setup.commands && setup.commands.length > 0
        ? mergeCommands(thread.commands, setup.commands)
        : thread.commands;
    const acpModel =
      setup.configs?.find((item) => item.id === "model")?.currentValue ||
      thread.config.model ||
      "";
    const fillContext = (rows: ChatModelInfo[], source: ChatModelInfo[]) => {
      if (!source.length) return rows;
      const byId = new Map(source.map((item) => [item.id, item.context]));
      return rows.map((row) => {
        if (typeof row.context === "number" && row.context > 0) return row;
        const ctx = byId.get(row.id);
        return typeof ctx === "number" && ctx > 0 ? { ...row, context: ctx } : row;
      });
    };
    const catalogModels = catalogRef.current?.models ?? [];
    const contextSource = [
      ...catalogModels,
      ...thread.models,
      ...(setup.models ?? []),
    ];
    const setupModels =
      setup.models && setup.models.length > 0
        ? fillContext(setup.models, contextSource)
        : setup.models;
    const grouped =
      catalogRef.current ??
      (setupModels && setupModels.length > 0 ? groupModelCatalog(setupModels, acpModel) : null);
    // Workspace last-model (DB) beats ACP session default when thread has no saved model.
    const config = seedConfigFromPrefs(
      { ...thread.config },
      grouped ?? catalogRef.current,
      prefsRef.current,
      !thread.config.model?.trim(),
    );
    if (grouped) {
      if (!catalogRef.current) catalogRef.current = grouped;
      else if (catalogRef.current) {
        // Keep known context windows when ACP re-sends null-context rows.
        catalogRef.current = {
          ...catalogRef.current,
          models: fillContext(catalogRef.current.models, contextSource),
        };
      }
      // Prefer seeded prefs model over ACP currentValue as picker fallback.
      const next = pickerFromCatalog(grouped, t, config, config.model || acpModel);
      return {
        ...thread,
        modes: setup.modes && setup.modes.length > 0 ? setup.modes : thread.modes,
        configs: next.configs,
        models: fillContext(next.models, contextSource),
        commands,
        config: next.config,
      };
    }
    const configs = setup.configs && setup.configs.length > 0 ? setup.configs : thread.configs;
    for (const option of configs) {
      if (!(option.id in config)) config[option.id] = option.currentValue;
    }
    return {
      ...thread,
      modes: setup.modes && setup.modes.length > 0 ? setup.modes : thread.modes,
      configs,
      models: setupModels && setupModels.length > 0 ? setupModels : thread.models,
      commands,
      config,
    };
  }

  async function loadOptions() {
    const origin = activeRef.current;
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "options", id: origin === LIVE ? undefined : origin }),
      });
      const body = (await response.json()) as {
        error?: string;
        modes?: ChatMode[];
        configs?: ChatConfig[];
        models?: ChatModelInfo[];
        commands?: SessionCommand[];
      };
      if (!response.ok) throw new Error(body.error || t("error.modes"));
      patch(origin, (thread) => {
        const setup = withSetup(thread, body);
        const catalog = catalogRef.current;
        if (!catalog || !prefsRef.current.model) return setup;
        // Re-assert last-model after ACP options so session default cannot stick.
        return applyCatalog(setup, catalog, t, prefsRef.current, true);
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("error.modes"));
    }
  }

  function removePhoto(id: string) {
    patch(activeRef.current, (thread) => ({
      ...thread,
      photos: thread.photos.filter((photo) => photo.id !== id),
    }));
  }

  function addPhotos(files: FileList) {
    const origin = activeRef.current;
    const room = 5 - (threads[origin]?.photos.length ?? 0);
    const picked = [...files].slice(0, Math.max(room, 0));
    if (files.length > picked.length) toast.error(t("error.photos"));
    if (picked.length === 0) return;

    void (async () => {
      const prepared: PreparedPhoto[] = [];
      for (const file of picked) {
        try {
          prepared.push(await prepareAttachment(file));
        } catch (error) {
          toast.error(error instanceof Error ? error.message : t("error.addPhoto"));
        }
      }
      if (prepared.length === 0) return;
      patch(origin, (thread) => ({
        ...thread,
        photos: [...thread.photos, ...prepared].slice(0, 5),
      }));
    })();
  }

  function setDraftCaret(pos: number) {
    const safe = Number.isFinite(pos) ? Math.max(0, Math.floor(pos)) : 0;
    draftCaretRef.current = safe;
  }

  function insert(path: string) {
    const clean = path.trim();
    if (!clean) return;
    const token = clean.startsWith("@") ? clean : `@${clean}`;
    patch(activeRef.current, (thread) => {
      const draft = thread.draft;
      const at = Math.min(Math.max(draftCaretRef.current ?? draft.length, 0), draft.length);
      const padLeft = at > 0 && !/\s/.test(draft.charAt(at - 1)) ? " " : "";
      const padRight = at < draft.length && !/\s/.test(draft.charAt(at)) ? " " : "";
      const chunk = `${padLeft}${token}${padRight}`;
      const next = `${draft.slice(0, at)}${chunk}${draft.slice(at)}`;
      draftCaretRef.current = at + chunk.length;
      draftRef.current = next;
      return { ...thread, draft: next };
    });
  }

  function mergeReplay(thread: ThreadView, replay: TranscriptMessage[]) {
    if (thread.busy) return thread;
    if (replay.length === 0) return thread;
    // Empty local view must accept user-only history (no assistant yet).
    if (thread.messages.length === 0) {
      return { ...thread, messages: replay.map(messageFrom) };
    }
    // After edit/resend truncate, never restore a longer remote tail.
    if (
      (thread.messagesRevision ?? 0) > 0 &&
      replay.length > thread.messages.length
    ) {
      return thread;
    }
    const remoteAssist = replay.filter((message) => message.role === "assistant" && message.text.trim());
    if (remoteAssist.length === 0) return thread;
    const localAssist = thread.messages.filter(
      (message) => message.role === "assistant" && message.text.trim(),
    );
    const remoteLen = remoteAssist.reduce((sum, message) => sum + message.text.length, 0);
    const localLen = localAssist.reduce((sum, message) => sum + message.text.length, 0);
    const localParts = localAssist.filter(
      (message) => message.role === "assistant" && message.parts.length > 0,
    ).length;
    const remoteParts = remoteAssist.filter((message) => {
      if (message.role !== "assistant") return false;
      return Array.isArray(message.parts) && message.parts.length > 0;
    }).length;
    // Keep chronological local parts (shell/tools interleaved) unless remote also has parts.
    if (localParts > 0 && remoteParts === 0) return thread;
    if (remoteAssist.length < localAssist.length) return thread;
    if (remoteAssist.length === localAssist.length && remoteLen <= localLen) return thread;
    const remoteMessages = replay.map(messageFrom);
    const localUsers = thread.messages.filter((message) => message.role === "user");
    let userIndex = 0;
    return {
      ...thread,
      messages: remoteMessages.map((message) => {
        if (message.role !== "user") return message;
        const local = localUsers[userIndex++];
        if (!local || local.role !== "user") return message;
        const remoteImages = message.images.length;
        const localImages = local.images.length;
        const remoteFiles = message.files.length;
        const localFiles = local.files.length;
        if (localImages > remoteImages || localFiles > remoteFiles) {
          return {
            ...message,
            images: localImages > remoteImages ? local.images : message.images,
            files: localFiles > remoteFiles ? local.files : message.files,
          };
        }
        if (remoteImages > 0 || remoteFiles > 0) return message;
        if (!localImages && !localFiles) return message;
        return { ...message, images: local.images, files: local.files };
      }),
    };
  }

  function touchRecent(id: string) {
    recentIdsRef.current = [id, ...recentIdsRef.current.filter((item) => item !== id)].slice(0, 5);
  }

  function pruneThreadViews(current: Record<string, ThreadView>, keepId: string) {
    const keep = new Set<string>([LIVE, keepId, ...recentIdsRef.current]);
    const next: Record<string, ThreadView> = {};
    for (const [id, view] of Object.entries(current)) {
      if (keep.has(id) || view.busy || view.queue.length > 0) next[id] = view;
    }
    if (!next[LIVE]) next[LIVE] = fresh();
    return next;
  }

  function openThread(id: string, prompts: string[], replay: TranscriptMessage[] = []) {
    activeRef.current = id;
    setActiveId(id);
    setPlanPrompt(null);
    setAskPrompt(null);
    setPermissionPrompt(null);
    touchRecent(id);
    const cachedDraft = readComposerDraft(workspaceKeyRef.current, id);
    void workspaceThreadKey().then(async (workspace) => {
      workspaceKeyRef.current = workspace;
      writeLastThreadId(workspace, id);
      const saved =
        readComposerDraft(workspace, id) || (await hydrateComposerDraft(workspace, id));
      if (!saved || activeRef.current !== id) return;
      if (!draftRef.current.trim()) draftRef.current = saved;
      setThreads((current) => {
        const thread = current[id];
        if (!thread || thread.draft.trim()) return current;
        return { ...current, [id]: { ...thread, draft: saved } };
      });
    });
    setThreads((current) => {
      const existing = current[id];
      const liveDraft = current[LIVE]?.draft?.trim() ? current[LIVE]!.draft : "";
      const hasPayload = replay.length > 0 || prompts.length > 0;
      const idle = !existing || (!existing.busy && existing.queue.length === 0);
      // Keep in-progress typing (LIVE / draftRef) when autoload switches onto a real thread.
      const keepDraft =
        (existing?.draft?.trim() ? existing.draft : "") ||
        cachedDraft ||
        draftRef.current.trim() ||
        liveDraft ||
        "";
      draftRef.current = keepDraft;
      if (keepDraft) writeComposerDraft(workspaceKeyRef.current, id, keepDraft);
      const nextView =
        idle && hasPayload
          ? {
              ...fresh(prompts, replay),
              draft: keepDraft,
              photos: existing?.photos ?? [],
            }
          : existing
            ? {
                ...mergeReplay(existing, replay),
                draft: existing.draft.trim() ? existing.draft : keepDraft,
              }
            : { ...fresh(prompts, replay), draft: keepDraft };
      return pruneThreadViews({ ...current, [id]: nextView }, id);
    });
  }

  const hydrateActive = useCallback(async (opts?: { full?: boolean; force?: boolean }) => {
    const id = activeRef.current;
    if (!id || id === LIVE) return;
    try {
      const query = opts?.full
        ? `id=${encodeURIComponent(id)}&full=1`
        : `id=${encodeURIComponent(id)}&tail=40`;
      const response = await fetch(`/api/threads?${query}`, { cache: "no-store" });
      if (!response.ok) return;
      const body = (await response.json()) as {
        thread?: {
          prompts?: string[];
          messages?: TranscriptMessage[];
          updatedAt?: string;
          hasMoreOlder?: boolean;
          modeId?: string;
          config?: Record<string, string>;
        };
      };
      const prompts = body.thread?.prompts ?? [];
      const replay = (body.thread?.messages ?? []) as TranscriptMessage[];
      const updatedAt = typeof body.thread?.updatedAt === "string" ? body.thread.updatedAt : "";
      const hasMoreOlder = Boolean(body.thread?.hasMoreOlder) && !opts?.full;
      const remoteModeId =
        typeof body.thread?.modeId === "string" && body.thread.modeId
          ? body.thread.modeId
          : "";
      const remoteConfig =
        body.thread?.config && typeof body.thread.config === "object" ? body.thread.config : null;
      if (replay.length === 0 && prompts.length === 0) return;
      setThreads((current) => {
        const view = current[id];
        if (
          !opts?.force &&
          !opts?.full &&
          view &&
          view.messages.length > 0 &&
          updatedAt &&
          view.hydratedUpdatedAt === updatedAt
        ) {
          return current;
        }
        const keepDraft =
          (view?.draft?.trim() ? view.draft : "") ||
          draftRef.current.trim() ||
          readComposerDraft(workspaceKeyRef.current, id) ||
          "";
        const keepPhotos = view?.photos ?? [];
        if (keepDraft && !draftRef.current.trim()) draftRef.current = keepDraft;
        const applyPrefs = <T extends { modeId: string; config: Record<string, string> }>(thread: T): T => {
          const mergedConfig =
            remoteConfig && Object.keys(remoteConfig).length > 0
              ? { ...thread.config, ...remoteConfig }
              : { ...thread.config };
          const catalog = catalogRef.current;
          const seeded = seedConfigFromPrefs(
            mergedConfig,
            catalog,
            prefsRef.current,
            !mergedConfig.model?.trim(),
          );
          const withPicker =
            catalog && seeded.model
              ? pickerFromCatalog(catalog, t, seeded, seeded.model)
              : null;
          return {
            ...thread,
            modeId: remoteModeId || thread.modeId || readLastModeIdLocal(workspaceKeyRef.current) || "agent",
            config: withPicker?.config ?? seeded,
            ...(withPicker
              ? { configs: withPicker.configs, models: withPicker.models }
              : {}),
          };
        };
        if (!view || (view.messages.length === 0 && !view.busy && view.queue.length === 0)) {
          // fresh() starts with draft:"" — must not wipe composer while loading messages.
          return {
            ...current,
            [id]: applyPrefs({
              ...fresh(prompts, replay),
              draft: keepDraft,
              photos: keepPhotos,
              hasMoreOlder,
              hydratedUpdatedAt: updatedAt || view?.hydratedUpdatedAt,
            }),
          };
        }
        const next = mergeReplay(view, replay);
        const merged = applyPrefs({
          ...next,
          draft: next.draft.trim() ? next.draft : keepDraft,
          photos: next.photos?.length ? next.photos : keepPhotos,
          hasMoreOlder: opts?.full ? false : hasMoreOlder || Boolean(next.hasMoreOlder),
          hydratedUpdatedAt: updatedAt || next.hydratedUpdatedAt,
        });
        if (
          merged === view ||
          (next === view &&
            merged.hasMoreOlder === view.hasMoreOlder &&
            merged.hydratedUpdatedAt === view.hydratedUpdatedAt &&
            merged.draft === view.draft)
        ) {
          return current;
        }
        return {
          ...current,
          [id]: merged,
        };
      });
    } catch {
      return;
    }
  }, []);

  const loadEarlierMessages = useCallback(async () => {
    await hydrateActive({ full: true, force: true });
  }, [hydrateActive]);

  async function removeThread(id: string) {
    const response = await fetch("/api/threads", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) throw new Error(body.error || t("error.delete"));
    const wasActive = activeRef.current === id;
    if (wasActive) {
      activeRef.current = LIVE;
      setActiveId(LIVE);
    }
    setThreads((current) => {
      const next = { ...current };
      delete next[id];
      if (wasActive) next[LIVE] = fresh();
      return pruneThreadViews(next, wasActive ? LIVE : activeRef.current);
    });
  }

  useEffect(() => {
    void fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "warm" }),
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/commands", { cache: "no-store" })
      .then((response) => response.json())
      .then((body: { commands?: SessionCommand[] }) => {
        const commands = body.commands ?? [];
        if (cancelled || commands.length === 0) return;
        commandsRef.current = commands;
        setThreads((current) => {
          const next: Record<string, ThreadView> = {};
          for (const [id, thread] of Object.entries(current)) {
            next[id] = { ...thread, commands: mergeCommands(commands, thread.commands) };
          }
          return next;
        });
      })
      .catch(() => undefined);
    const load = (retries: number): Promise<void> =>
      fetch("/api/catalog", { cache: "no-store" })
      .then((response) => response.json())
      .then(async (catalog: Catalog) => {
        if (cancelled) return;
        if (!catalog.models?.length) {
          if (retries > 0) setTimeout(() => void load(retries - 1), 4000);
          return;
        }
        catalogRef.current = catalog;
        const workspace = await workspaceThreadKey();
        if (cancelled) return;
        const hydrated = await hydrateWorkspacePrefs(workspace);
        if (cancelled) return;
        const prefs = hydrated.lastModel.model
          ? hydrated.lastModel
          : readLastModelPrefs(workspace);
        prefsRef.current = prefs;
        const lastMode = hydrated.lastModeId || readLastModeIdLocal(workspace);
        setThreads((current) => {
          const next: Record<string, ThreadView> = {};
          for (const [id, thread] of Object.entries(current)) {
            // Always re-apply workspace last-model from DB/LS; prefsRef tracks user picks.
            const force = Boolean(prefs.model);
            const withCatalog = applyCatalog(thread, catalog, t, prefs, force);
            next[id] = {
              ...withCatalog,
              modeId:
                thread.modeId && thread.modeId !== "agent"
                  ? thread.modeId
                  : lastMode || withCatalog.modeId,
            };
          }
          return next;
        });
      })
      .catch(() => {
        if (!cancelled && retries > 0) setTimeout(() => void load(retries - 1), 4000);
      });
    void load(3);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (autoNewDone.current) return;
    autoNewDone.current = true;
    let cancelled = false;
    void (async () => {
      try {
        const workspace = await workspaceThreadKey();
        const prefs = await hydrateWorkspacePrefs(workspace);
        if (cancelled) return;
        prefsRef.current = prefs.lastModel.model
          ? prefs.lastModel
          : readLastModelPrefs(workspace);
        if (prefs.lastModeId) {
          // Seed LIVE mode before open so withSetup/fresh see workspace last-mode.
          patch(LIVE, (thread) => ({ ...thread, modeId: prefs.lastModeId || thread.modeId }));
        }
        const rows = await loadThreads();
        if (cancelled) return;
        if (rows.length > 0) {
          const preferred = prefs.lastThreadId || readLastThreadId(workspace);
          const pick = rows.find((thread) => thread.id === preferred) ?? rows[0];
          if (!pick || activeRef.current !== LIVE) return;
          workspaceKeyRef.current = workspace;
          // openThread restores composer draft for this id (fresh() alone wiped it).
          openThread(pick.id, pick.prompts, (pick.messages ?? []) as TranscriptMessage[]);
          // Do not block UI on full hydrate — tail loads in background.
          void hydrateActive();
          void loadOptions();
          return;
        }
        // Empty workspace: create first thread only when entering via launcher/picker.
        if (autoNew) {
          await createThread();
          await loadOptions();
        }
      } catch (error) {
        if (autoNew) {
          toast.error(error instanceof Error ? error.message : t("error.createThread"));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrateActive]);

  useEffect(() => {
    const timer = setInterval(() => {
      void loadThreads(true)
        .then((rows) => {
          const remote = rows.find((thread) => thread.id === activeRef.current);
          if (!remote) return;
          const view = threadsRef.current[remote.id];
          const stampOk =
            Boolean(view?.hydratedUpdatedAt) && view!.hydratedUpdatedAt === remote.updatedAt;
          if (!stampOk) void hydrateActive();
          setThreads((current) => {
            const live = current[remote.id];
            if (!live) return current;
            const known = live.messages
              .filter((message) => message.role === "user")
              .map((message) => message.text);
            if (remote.prompts.length <= known.length) return current;
            const samePrefix = remote.prompts
              .slice(0, known.length)
              .every((prompt, index) => prompt === known[index]);
            if (!samePrefix) return current;
            const added = remote.prompts.slice(known.length).map((text) => ({
              id: crypto.randomUUID(),
              role: "user" as const,
              text,
              images: [] as string[],
              files: [] as string[],
              startedAt: Date.now(),
            }));
            return {
              ...current,
              [remote.id]: { ...live, messages: [...live.messages, ...added] },
            };
          });
        })
        .catch(() => undefined);
    }, 12000);
    return () => clearInterval(timer);
  }, [hydrateActive]);

  async function createThread() {
    const response = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "new" }),
    });
    const body = (await response.json()) as { id?: string; error?: string };
    if (!response.ok || !body.id) {
      throw new Error(body.error || t("error.openThread"));
    }
    activeRef.current = body.id;
    setActiveId(body.id);
    touchRecent(body.id);
    void workspaceThreadKey().then((workspace) => writeLastThreadId(workspace, body.id!));
    setThreads((current) => pruneThreadViews({ ...current, [body.id!]: fresh() }, body.id!));
    upsertThread({
      id: body.id,
      title: "Новий тред",
      updatedAt: new Date().toISOString(),
      prompts: [],
      messages: [],
    });
  }

  function takeNext(origin: string): QueuedPrompt | null {
    const jumped = jumpRef.current.get(origin);
    if (jumped) {
      jumpRef.current.delete(origin);
      return jumped;
    }
    let taken: QueuedPrompt | null = null;
    setThreads((current) => {
      const thread = current[origin];
      if (!thread || thread.queue.length === 0) return current;
      taken = thread.queue[0] ?? null;
      return { ...current, [origin]: { ...thread, queue: thread.queue.slice(1) } };
    });
    return taken;
  }

  function runPrompt(input: {
    origin: string;
    text: string;
    photos: PreparedPhoto[];
    modeId: string;
    config: Record<string, string>;
    skill?: string;
  }) {
    const { text, photos, modeId, skill } = input;
    const config = acpConfig(input.config, catalogRef.current);
    let box = input.origin;
    haltRef.current.delete(box);
    busyRef.current.add(box);
    const assistantId = crypto.randomUUID();
    const userMessageId = crypto.randomUUID();
    wipeDraftPersist(box);
    patch(box, (thread) => ({
      ...thread,
      draft: "",
      photos: [],
      command: null,
      busy: true,
      messages: [
        ...thread.messages,
        { id: userMessageId, role: "user", text, images: photos.filter((photo) => photo.src).map((photo) => photo.src), files: photos.filter((photo) => !photo.src).map((photo) => photo.name), startedAt: Date.now() },
        {
          id: assistantId,
          role: "assistant",
          text: "",
          thought: "",
          steps: [],
          parts: [],
          pending: true,
          startedAt: Date.now(),
        },
      ],
    }));
    const retarget = (update: (thread: ThreadView) => ThreadView) => patch(box, update);
    let textBuf = "";
    let thoughtBuf = "";
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const flushBuffers = () => {
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      const textChunk = textBuf;
      const thoughtChunk = thoughtBuf;
      textBuf = "";
      thoughtBuf = "";
      if (!textChunk && !thoughtChunk) return;
      retarget((thread) => ({
        ...thread,
        messages: patchAssistant(thread.messages, assistantId, (message) => {
          let parts = message.parts;
          if (thoughtChunk) {
            parts = appendThought(parts, thoughtChunk);
            if (looksLikeSummarization(thoughtChunk)) {
              parts = appendNotice(parts, "summarizing", "summary");
            }
          }
          if (textChunk) {
            parts = appendText(parts, textChunk);
            if (looksLikeSummarization(textChunk)) {
              parts = appendNotice(parts, "summarizing", "summary");
            }
          }
          return withParts(message, parts);
        }),
      }));
    };
    const scheduleFlush = () => {
      if (!flushTimer) flushTimer = setTimeout(flushBuffers, 32);
    };
    const controller = new AbortController();
    abortRef.current.set(box, controller);

    void (async () => {
      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            text,
            skill,
            threadId: box === LIVE ? undefined : box,
            turnId: assistantId,
            userMessageId,
            modeId,
            config,
            images: photos.map((photo) => ({ mimeType: photo.mimeType, data: photo.data, name: photo.name })),
          }),
        });
        if (!response.ok) {
          let message = t("error.openChat");
          try {
            const body = (await response.json()) as { error?: string };
            if (body.error) message = body.error;
          } catch {
            message = t("error.openChat");
          }
          throw new Error(message);
        }
        if (!response.body) throw new Error(t("error.openChat"));

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let carry = "";

        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          carry += decoder.decode(chunk.value, { stream: true });
          const frames = carry.split("\n\n");
          carry = frames.pop() ?? "";

          for (const frame of frames) {
            const dataLine = frame.split("\n").find((line) => line.startsWith("data: "));
            if (!dataLine) continue;
            const event = JSON.parse(dataLine.slice(6)) as ChatEvent;
            if (event.type === "modes") {
              retarget((thread) => withSetup(thread, event));
            } else if (event.type === "session" && event.id !== box) {
              const nextId = event.id;
              const previous = box;
              setThreads((current) => {
                const live = current[previous];
                if (!live) return current;
                const rest = { ...current };
                delete rest[previous];
                rest[nextId] = live;
                return rest;
              });
              renameCachedThread(previous, nextId);
              setActiveId((current) => (current === previous ? nextId : current));
              if (activeRef.current === previous) activeRef.current = nextId;
              busyRef.current.delete(previous);
              busyRef.current.add(nextId);
              abortRef.current.set(nextId, controller);
              abortRef.current.delete(previous);
              box = nextId;
              if (event.forked) {
                toast.message(t("error.forked"));
              }
            } else if (event.type === "text") {
              textBuf += event.text;
              scheduleFlush();
            } else if (event.type === "thought") {
              thoughtBuf += event.text;
              scheduleFlush();
            } else if (event.type === "tool") {
              flushBuffers();
              const toolStatus = event.status ?? "";
              const toolKind = event.kind ?? "";
              const earlyTool =
                !toolStatus ||
                toolStatus === "pending" ||
                toolStatus === "in_progress" ||
                toolStatus === "running";
              if (
                earlyTool &&
                event.paths.length > 0 &&
                toolKind !== "read" &&
                toolKind !== "search" &&
                toolKind !== "think"
              ) {
                void fetch("/api/checkpoints", {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({
                    action: "snapshot",
                    threadId: box,
                    turnId: assistantId,
                    paths: event.paths,
                  }),
                }).catch(() => undefined);
              }
              retarget((thread) => ({
                ...thread,
                messages: patchAssistant(thread.messages, assistantId, (message) => {
                  const known = message.steps.find((step) => step.id === event.id);
                  const urls =
                    event.urls && event.urls.length > 0
                      ? [...new Set([...(known?.urls ?? []), ...event.urls])]
                      : known?.urls;
                  const nextTitle = event.title ?? known?.title ?? t("chat.tool");
                  const nextKind = normalizeToolKind(event.kind ?? known?.kind, nextTitle);
                  const step: ChatStep = known
                    ? {
                        ...known,
                        title: nextTitle,
                        kind: nextKind,
                        status: event.status ?? known.status,
                        paths: event.paths.length > 0 ? event.paths : known.paths,
                        urls,
                        // Keep growing shell output when ACP streams into diff.
                        diff: event.diff ?? known.diff,
                      }
                    : {
                        id: event.id,
                        title: nextTitle,
                        kind: nextKind,
                        status: event.status || "in_progress",
                        paths: event.paths,
                        urls,
                        diff: event.diff,
                      };
                  return withParts(message, upsertTool(message.parts, step));
                }),
              }));
              // Only CreatePlan tool completions show a plan card — bare *.plan.md in Read/Shell paths must not.
              const title = event.title || "";
              const isCreatePlanTool =
                /create\s*plan/i.test(title) || /create_plan/i.test(title) || /create_plan/i.test(toolKind);
              const mergedPaths = event.paths.length ? event.paths : [];
              const planPath = isCreatePlanTool
                ? mergedPaths.find((item) => isPlanMarkdownPath(item)) ||
                  extractPlanPathFromText(title) ||
                  mergedPaths[0]
                : undefined;
              const toolDone = /^(completed|success|done|ok)$/i.test(toolStatus);
              if (planPath && toolDone) {
                void (async () => {
                  try {
                    const response = await fetch(
                      `/api/files?edit=1&path=${encodeURIComponent(planPath)}`,
                      { cache: "no-store" },
                    );
                    const body = (await response.json()) as {
                      text?: string;
                      path?: string;
                    };
                    if (!response.ok || typeof body.text !== "string") return;
                    const parsed = parsePlanMarkdown(body.text);
                    const openPath = body.path || planPath;
                    mergePlanPrompt({
                      requestId: 0,
                      name: parsed.name,
                      overview: parsed.overview,
                      plan: parsed.plan,
                      todos: parsed.todos,
                      relative: openPath,
                      planUri: null,
                      afterMessageId: planAfterMessageId(),
                    });
                    if (parsed.todos.length) setTodos(parsed.todos);
                    // View plan opens the file; do not auto-open on hydrate.
                  } catch {
                    /* ignore missing plan file */
                  }
                })();
              }
            } else if (event.type === "ask") {
              flushBuffers();
              setAskPrompt({
                requestId: event.requestId,
                title: event.title,
                questions: event.questions,
              });
            } else if (event.type === "plan") {
              flushBuffers();
              const afterMessageId = planAfterMessageId();
              if (event.todos.length) setTodos(event.todos);
              // Show the card only after plan-preview writes the .plan.md (not before create/save).
              void fetch("/api/chat/client", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  kind: "plan-preview",
                  requestId: event.requestId,
                  name: event.name,
                  overview: event.overview,
                  plan: event.plan,
                  todos: event.todos,
                }),
              })
                .then(async (response) => {
                  const body = (await response.json().catch(() => ({}))) as {
                    relative?: string;
                    planUri?: string;
                  };
                  if (!response.ok || !body.relative) return;
                  mergePlanPrompt({
                    requestId: event.requestId,
                    name: event.name,
                    overview: event.overview,
                    plan: event.plan,
                    todos: event.todos,
                    relative: body.relative,
                    planUri: body.planUri ?? null,
                    afterMessageId,
                  });
                  void fetch("/api/chat/client", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      kind: "plan",
                      requestId: event.requestId,
                      outcome: { outcome: "accepted" },
                      name: event.name,
                      overview: event.overview,
                      plan: event.plan,
                      todos: event.todos,
                    }),
                  })
                    .then(() => {
                      setPlanPrompt((current) =>
                        current && current.requestId === event.requestId
                          ? { ...current, requestId: 0, afterMessageId: current.afterMessageId, built: current.built }
                          : current,
                      );
                    })
                    .catch(() => undefined);
                })
                .catch(() => undefined);
            } else if (event.type === "permission") {
              flushBuffers();
              setPermissionPrompt({
                requestId: event.requestId,
                title: event.title,
                options: event.options,
              });
            } else if (event.type === "todos") {
              setTodos((current) =>
                event.merge
                  ? [
                      ...current.filter((todo) => !event.todos.some((next) => next.id === todo.id)),
                      ...event.todos,
                    ]
                  : event.todos,
              );
            } else if (event.type === "task") {
              setTasks((current) => {
                const next = [...current];
                for (const task of event.tasks) {
                  const index = next.findIndex((item) => item.id === task.id);
                  if (index >= 0) next[index] = { ...next[index], ...task };
                  else next.push(task);
                }
                return next.slice(-12);
              });
            } else if (event.type === "image") {
              flushBuffers();
              retarget((thread) => ({
                ...thread,
                messages: patchAssistant(thread.messages, assistantId, (message) => {
                  const line = event.description ? `\n${event.description}` : "";
                  if (!event.src) {
                    return line ? withParts(message, appendText(message.parts, line)) : message;
                  }
                  const step: ChatStep = {
                    id: `image-${Date.now()}`,
                    title: event.description || "image",
                    kind: "image",
                    status: "completed",
                    paths: event.path ? [event.path] : [],
                    urls: [event.src],
                  };
                  return withParts(message, appendImageStep(message.parts, step, line));
                }),
              }));
            } else if (event.type === "error") {
              throw new Error(event.message);
            }
          }
        }
        flushBuffers();
      } catch (error) {
        const aborted = error instanceof DOMException && error.name === "AbortError";
        if (!aborted) {
          logClientError("chat.runPrompt", error);
          toast.error(error instanceof Error ? error.message : t("error.chat"));
        }
      } finally {
        flushBuffers();
        abortRef.current.delete(box);
        busyRef.current.delete(box);
        retarget((thread) => ({
          ...thread,
          busy: false,
          messages: patchAssistant(thread.messages, assistantId, (message) => {
            const status = haltRef.current.has(box) ? "cancelled" : "completed";
            return withParts(
              { ...message, pending: false, endedAt: Date.now() },
              finalizeToolParts(
                message.parts.map((part) =>
                  part.kind === "notice" && part.text === "summarizing"
                    ? { ...part, text: "summarized" }
                    : part,
                ),
                status,
              ),
            );
          }),
        }));
        if (haltRef.current.has(box)) {
          haltRef.current.delete(box);
          const pending = pendingEditRef.current;
          if (pending && pending.origin === box) {
            pendingEditRef.current = null;
            void applyEditAndRun(pending);
            return;
          }
          return;
        }
        const next = takeNext(box);
        if (next) {
          runPrompt({
            origin: box,
            text: next.text,
            photos: next.photos,
            modeId: next.modeId,
            config: next.config,
            skill: next.skill,
          });
        }
      }
    })();
  }

  async function applyEditAndRun(edit: {
    origin: string;
    messageId: string;
    text: string;
    photos: PreparedPhoto[];
    modeId: string;
    config: Record<string, string>;
    skill?: string;
  }) {
    wipeDraftPersist(edit.origin);
    const view = threadsRef.current[edit.origin] ?? threads[edit.origin];
    const index = view?.messages.findIndex((message) => message.id === edit.messageId) ?? -1;
    if (index < 0) {
      toast.error(t("error.openChat"));
      return;
    }
    const keepMessages = index;
    const keepUserTurns = view.messages
      .slice(0, index)
      .filter((message) => message.role === "user").length;
    // Truncate UI immediately so regenerate is visible while the server resets ACP.
    patch(edit.origin, (thread) => {
      const at = thread.messages.findIndex((message) => message.id === edit.messageId);
      if (at < 0) return thread;
      return {
        ...thread,
        modeId: edit.modeId,
        config: edit.config,
        draft: "",
        photos: [],
        command: null,
        queue: [],
        busy: false,
        messagesRevision: (thread.messagesRevision ?? 0) + 1,
        messages: thread.messages.slice(0, at),
      };
    });
    if (edit.origin !== LIVE && /^[0-9a-f-]{36}$/i.test(edit.origin)) {
      try {
        const response = await fetch("/api/chat/truncate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            threadId: edit.origin,
            keepMessages,
            keepUserTurns,
          }),
        });
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error || t("error.openChat"));
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("error.openChat"));
        return;
      }
    }
    runPrompt({
      origin: edit.origin,
      text: edit.text,
      photos: edit.photos,
      modeId: edit.modeId,
      config: edit.config,
      skill: edit.skill,
    });
  }

  function editAndResend(
    messageId: string,
    input: {
      text: string;
      photos: PreparedPhoto[];
      modeId: string;
      config: Record<string, string>;
      skill?: string;
    },
  ) {
    const origin = activeRef.current;
    const payload = { origin, messageId, ...input };
    pendingEditRef.current = payload;
    if (busyRef.current.has(origin)) {
      haltRef.current.add(origin);
      jumpRef.current.delete(origin);
      abortRef.current.get(origin)?.abort();
      void fetch("/api/chat/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ threadId: origin === LIVE ? undefined : origin }),
      }).catch(() => undefined);
      // If the in-flight stream never settles, still apply the edit.
      window.setTimeout(() => {
        const pending = pendingEditRef.current;
        if (!pending || pending.messageId !== messageId || pending.origin !== origin) return;
        pendingEditRef.current = null;
        busyRef.current.delete(origin);
        void applyEditAndRun(pending);
      }, 2000);
      return;
    }
    pendingEditRef.current = null;
    void applyEditAndRun(payload);
  }

  function buildPlan(input?: { path?: string | null }) {
    const origin = activeRef.current;
    const view = threads[origin];
    const rel = (input?.path || "").trim().replace(/^@/, "");
    // Plain path (no leading @) so the user bubble matches normal messages — no mid-sentence path chip.
    const prompt = rel ? t("acp.buildPrompt", { path: rel }) : t("acp.buildPromptBare");
    // Keep card in chronology; hide Build. Build prompt always appends at the end of the thread.
    // Never clear the composer draft — Build must not interrupt typing or the in-flight reply.
    setPlanPrompt((current) => (current ? { ...current, built: true } : current));
    const config = view
      ? withVisibleModels(view.configs, view.models, view.config, hiddenModels, catalogRef.current?.variants ?? []).config
      : {};
    if (view?.busy || busyRef.current.has(origin)) {
      const item: QueuedPrompt = {
        id: crypto.randomUUID(),
        text: prompt,
        photos: [],
        modeId: "agent",
        config,
      };
      patch(origin, (thread) => ({
        ...thread,
        queue: [...thread.queue, item],
      }));
      return;
    }
    // Switch mode for the build turn only — leave draft/photos/command untouched.
    patch(origin, (thread) => ({ ...thread, modeId: "agent" }));
    runPrompt({ origin, text: prompt, photos: [], modeId: "agent", config });
  }

  function send() {
    const origin = activeRef.current;
    const view = threads[origin];
    // Prefer sync draftRef — startTransition may not have committed thread.draft yet.
    let typed = (draftRef.current || view?.draft || "").trim();
    if (typed.startsWith("&")) {
      const cloud = typed.replace(/^&\s*/, "").trim();
      openInBrowser(
        cloud
          ? `https://cursor.com/agents?prompt=${encodeURIComponent(cloud)}`
          : "https://cursor.com/agents",
        true,
      );
      toast.message("Cloud agent");
      setDraft("");
      return;
    }
    const rows = view?.commands ?? [];
    const catalogHits = findCatalogCommands(typed, rows);
    const text = typed;
    // First skill path kept for queue/legacy; API expands all catalog slash skills in text.
    const skill = catalogHits.find((item) => item.path)?.path || undefined;
    const page = explicitPage(text);
    if (page) openInBrowser(page, true);
    const photos = view?.photos ?? [];
    const modeId = view?.modeId ?? "agent";
    const config = view
      ? withVisibleModels(view.configs, view.models, view.config, hiddenModels, catalogRef.current?.variants ?? []).config
      : {};
    if (!view || (text.length === 0 && photos.length === 0)) return;

    if (view.busy || busyRef.current.has(origin)) {
      const item: QueuedPrompt = {
        id: crypto.randomUUID(),
        text,
        photos,
        modeId,
        config,
        skill,
      };
      wipeDraftPersist(origin);
      patch(origin, (thread) => ({
        ...thread,
        draft: "",
        photos: [],
        command: null,
        queue: [...thread.queue, item],
      }));
      return;
    }

    runPrompt({ origin, text, photos, modeId, config, skill });
  }

  function stop() {
    const origin = activeRef.current;
    haltRef.current.add(origin);
    jumpRef.current.delete(origin);
    abortRef.current.get(origin)?.abort();
    void fetch("/api/chat/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threadId: origin === LIVE ? undefined : origin }),
    }).catch(() => undefined);
  }

  function sendNow(id: string) {
    const origin = activeRef.current;
    const picked: { item: QueuedPrompt | null } = { item: null };
    setThreads((current) => {
      const thread = current[origin];
      if (!thread) return current;
      const found = thread.queue.find((row) => row.id === id);
      if (!found) return current;
      picked.item = found;
      return { ...current, [origin]: { ...thread, queue: thread.queue.filter((row) => row.id !== id) } };
    });
    const item = picked.item;
    if (!item) return;
    haltRef.current.delete(origin);
    if (!busyRef.current.has(origin)) {
      runPrompt({
        origin,
        text: item.text,
        photos: item.photos,
        modeId: item.modeId,
        config: item.config,
        skill: item.skill,
      });
      return;
    }
    jumpRef.current.set(origin, item);
    abortRef.current.get(origin)?.abort();
    void fetch("/api/chat/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threadId: origin === LIVE ? undefined : origin }),
    }).catch(() => undefined);
  }

  function removeQueued(id: string) {
    patch(activeRef.current, (thread) => ({
      ...thread,
      queue: thread.queue.filter((item) => item.id !== id),
    }));
  }

  const [hiddenModels, setHiddenModels] = useState<string[]>(() => peekSettings()?.settings.hiddenModels ?? []);
  useEffect(() => {
    const stop = subscribeSettings((body) => {
      if (Array.isArray(body.settings?.hiddenModels)) setHiddenModels(body.settings.hiddenModels);
    });
    void loadSettings().catch(() => undefined);
    return stop;
  }, []);

  const active = threads[activeId] ?? emptyThread();
  const visible = withVisibleModels(active.configs, active.models, active.config, hiddenModels, catalogRef.current?.variants ?? []);
  const model: ChatModel = {
    activeId,
    messages: active.messages,
    draft: active.draft,
    photos: active.photos,
    modeId: active.modeId,
    modes: active.modes,
    configs: visible.configs,
    models: visible.models,
    commands: active.commands,
    command: active.command,
    config: visible.config,
    busy: active.busy,
    busyIds: Object.entries(threads)
      .filter(([, thread]) => thread.busy)
      .map(([id]) => id),
    setDraft,
    setMode,
    setCommand,
    setConfig,
    pickConfig,
    loadOptions,
    addPhotos,
    removePhoto,
    insert,
    setDraftCaret,
    send,
    buildPlan,
    stop,
    editAndResend,
    queue: active.queue,
    sendNow,
    removeQueued,
    openThread,
    createThread,
    removeThread,
    hydrateActive,
    hasMoreOlder: Boolean(active.hasMoreOlder),
    loadEarlierMessages,
    askPrompt,
    planPrompt,
    permissionPrompt,
    todos,
    tasks,
    clearAsk: () => setAskPrompt(null),
    clearPlan: () => setPlanPrompt(null),
    clearPermission: () => setPermissionPrompt(null),
  };

  return <ChatContext.Provider value={model}>{children}</ChatContext.Provider>;
}

export function useChatModel() {
  const model = useContext(ChatContext);
  if (!model) throw new Error("Chat is not ready");
  return model;
}
