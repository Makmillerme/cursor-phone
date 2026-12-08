"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n-provider";
import { prepareAttachment, type PreparedPhoto } from "@/components/photos";
import { openInBrowser } from "@/lib/browser-open";
import type { SessionCommand, TranscriptMessage } from "@/lib/chat-record";
import { explicitPage, isMcpWebUi, isSameOriginUrl, localServerUrls } from "@/lib/local-url";
import type { Catalog } from "@/lib/model-catalog";
import type { MessageKey } from "@/lib/i18n";
import {
  groupModelCatalog,
  isFamilyHidden,
  parseModelId,
  preferredEffort,
  resolveVariantId,
  type ModelVariant,
} from "@/lib/model-variant";
import { loadSettings, loadThreads, peekSettings, subscribeSettings } from "@/lib/sheet-data";

type Assistant = {
  id: string;
  role: "assistant";
  text: string;
  thought: string;
  steps: ChatStep[];
  pending: boolean;
};

type UserMessage = { id: string; role: "user"; text: string; images: string[]; files: string[] };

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
};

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
  | { type: "tool"; id: string; title?: string; kind?: string; status?: string; paths: string[]; urls?: string[] }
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
  loadOptions: () => Promise<void>;
  addPhotos: (files: FileList) => void;
  removePhoto: (id: string) => void;
  insert: (path: string) => void;
  send: () => void;
  stop: () => void;
  queue: QueuedPrompt[];
  sendNow: (id: string) => void;
  removeQueued: (id: string) => void;
  openThread: (id: string, prompts: string[], replay?: TranscriptMessage[]) => void;
  createThread: () => Promise<void>;
  removeThread: (id: string) => Promise<void>;
  hydrateActive: () => Promise<void>;
};

const LIVE = "live";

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
  const effortOptions = catalog.efforts[family] ?? [];
  const requested = config.reasoning_effort || parsed.effort || "";
  const effort = effortOptions.some((item) => item.value === requested)
    ? requested
    : preferredEffort(effortOptions.map((item) => item.value));
  const canFast = catalog.fastModels.includes(family);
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

function applyCatalog(thread: ThreadView, catalog: Catalog, t: Translate): ThreadView {
  const acpModel = thread.configs.find((item) => item.id === "model")?.currentValue ?? "";
  const next = pickerFromCatalog(catalog, t, thread.config, thread.config.model || acpModel);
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
    return { id: crypto.randomUUID(), role: "user", text: row.text, images: [], files: [] };
  }
  return {
    id: crypto.randomUUID(),
    role: "assistant",
    text: row.text,
    thought: row.thought,
    steps: row.steps,
    pending: false,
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
  const [threads, setThreads] = useState<Record<string, ThreadView>>({
    [LIVE]: emptyThread(),
  });
  const activeRef = useRef(LIVE);
  const busyRef = useRef(new Set<string>());
  const abortRef = useRef(new Map<string, AbortController>());
  const haltRef = useRef(new Set<string>());
  const jumpRef = useRef(new Map<string, QueuedPrompt>());
  const catalogRef = useRef<Catalog | null>(null);
  activeRef.current = activeId;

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
    const withCatalog = catalogRef.current ? applyCatalog(thread, catalogRef.current, t) : thread;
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

  function setDraft(value: string) {
    patch(activeRef.current, (thread) => ({ ...thread, draft: value }));
  }

  function setMode(id: string) {
    patch(activeRef.current, (thread) => ({ ...thread, modeId: id }));
  }

  function setCommand(name: string | null) {
    patch(activeRef.current, (thread) => ({ ...thread, command: name }));
  }

  function setConfig(id: string, value: string) {
    patch(activeRef.current, (thread) => {
      const config = { ...thread.config, [id]: value };
      const catalog = catalogRef.current;
      if (!catalog) return { ...thread, config };
      const next = pickerFromCatalog(catalog, t, config);
      return { ...thread, config: next.config, configs: next.configs, models: next.models };
    });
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
    const grouped =
      catalogRef.current ??
      (setup.models && setup.models.length > 0 ? groupModelCatalog(setup.models, acpModel) : null);
    const config = { ...thread.config };
    if (grouped) {
      if (!catalogRef.current) catalogRef.current = grouped;
      const next = pickerFromCatalog(grouped, t, config, acpModel);
      return {
        ...thread,
        modes: setup.modes && setup.modes.length > 0 ? setup.modes : thread.modes,
        configs: next.configs,
        models: next.models,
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
      models: setup.models && setup.models.length > 0 ? setup.models : thread.models,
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
      patch(origin, (thread) => withSetup(thread, body));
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
    const room = 4 - (threads[origin]?.photos.length ?? 0);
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
        photos: [...thread.photos, ...prepared].slice(0, 4),
      }));
    })();
  }

  function insert(path: string) {
    patch(activeRef.current, (thread) => ({
      ...thread,
      draft: thread.draft ? `${thread.draft} @${path}` : `@${path}`,
    }));
  }

  function mergeReplay(thread: ThreadView, replay: TranscriptMessage[]) {
    if (thread.busy) return thread;
    const remoteAssist = replay.filter((message) => message.role === "assistant" && message.text.trim());
    if (remoteAssist.length === 0) return thread;
    const localAssist = thread.messages.filter((message) => message.role === "assistant" && message.text.trim());
    const remoteLen = remoteAssist.reduce((sum, message) => sum + message.text.length, 0);
    const localLen = localAssist.reduce((sum, message) => sum + message.text.length, 0);
    if (remoteAssist.length < localAssist.length) return thread;
    if (remoteAssist.length === localAssist.length && remoteLen <= localLen) return thread;
    return { ...thread, messages: replay.map(messageFrom) };
  }

  function openThread(id: string, prompts: string[], replay: TranscriptMessage[] = []) {
    activeRef.current = id;
    setActiveId(id);
    setThreads((current) => {
      const existing = current[id];
      if (!existing) return { ...current, [id]: fresh(prompts, replay) };
      return { ...current, [id]: mergeReplay(existing, replay) };
    });
  }

  const hydrateActive = useCallback(async () => {
    const id = activeRef.current;
    if (!id || id === LIVE) return;
    try {
      const response = await fetch(`/api/threads?id=${encodeURIComponent(id)}`, { cache: "no-store" });
      if (!response.ok) return;
      const body = (await response.json()) as {
        thread?: { prompts?: string[]; messages?: TranscriptMessage[] };
      };
      const replay = (body.thread?.messages ?? []) as TranscriptMessage[];
      if (replay.length === 0) return;
      setThreads((current) => {
        const view = current[id];
        if (!view) return { ...current, [id]: fresh(body.thread?.prompts ?? [], replay) };
        const next = mergeReplay(view, replay);
        if (next === view) return current;
        return { ...current, [id]: next };
      });
    } catch {
      return;
    }
  }, []);

  async function removeThread(id: string) {
    const response = await fetch("/api/threads", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) throw new Error(body.error || t("error.delete"));
    setThreads((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    if (activeRef.current === id) {
      activeRef.current = LIVE;
      setActiveId(LIVE);
    }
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
      .then((catalog: Catalog) => {
        if (cancelled) return;
        if (!catalog.models?.length) {
          if (retries > 0) setTimeout(() => void load(retries - 1), 4000);
          return;
        }
        catalogRef.current = catalog;
        setThreads((current) => {
          const next: Record<string, ThreadView> = {};
          for (const [id, thread] of Object.entries(current)) next[id] = applyCatalog(thread, catalog, t);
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
    if (!autoNew || autoNewDone.current) return;
    autoNewDone.current = true;
    void createThread()
      .then(() => loadOptions())
      .catch((error) => toast.error(error instanceof Error ? error.message : t("error.createThread")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (autoNew) return;
    let cancelled = false;
    void loadThreads()
      .then((rows) => {
        if (cancelled) return;
        const latest = rows[0];
        if (!latest || activeRef.current !== LIVE) return;
        activeRef.current = latest.id;
        setActiveId(latest.id);
        setThreads((current) => {
          const replay = (latest.messages ?? []) as TranscriptMessage[];
          const existing = current[latest.id];
          if (!existing) return { ...current, [latest.id]: fresh(latest.prompts, replay) };
          const next = mergeReplay(existing, replay);
          if (next === existing) return current;
          return { ...current, [latest.id]: next };
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      void loadThreads(true)
        .then((rows) => {
          const remote = rows.find((thread) => thread.id === activeRef.current);
          if (!remote) return;
          setThreads((current) => {
            const view = current[remote.id];
            if (!view) return current;
            const replay = (remote.messages ?? []) as TranscriptMessage[];
            const merged = mergeReplay(view, replay);
            if (merged !== view) return { ...current, [remote.id]: merged };
            const known = view.messages.filter((message) => message.role === "user").map((message) => message.text);
            if (remote.prompts.length <= known.length) return current;
            const samePrefix = remote.prompts.slice(0, known.length).every((prompt, index) => prompt === known[index]);
            if (!samePrefix) return current;
            const added = remote.prompts.slice(known.length).map((text) => ({
              id: crypto.randomUUID(),
              role: "user" as const,
              text,
              images: [] as string[], files: [] as string[],
            }));
            return {
              ...current,
              [remote.id]: { ...view, messages: [...view.messages, ...added] },
            };
          });
        })
        .catch(() => undefined);
    }, 12000);
    return () => clearInterval(timer);
  }, []);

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
    setThreads((current) => ({ ...current, [body.id!]: fresh() }));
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
    patch(box, (thread) => ({
      ...thread,
      draft: "",
      photos: [],
      command: null,
      busy: true,
      messages: [
        ...thread.messages,
        { id: crypto.randomUUID(), role: "user", text, images: photos.filter((photo) => photo.src).map((photo) => photo.src), files: photos.filter((photo) => !photo.src).map((photo) => photo.name) },
        { id: assistantId, role: "assistant", text: "", thought: "", steps: [], pending: true },
      ],
    }));
    const retarget = (update: (thread: ThreadView) => ThreadView) => patch(box, update);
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
              retarget((thread) => ({
                ...thread,
                messages: thread.messages.map((message) => {
                  if (message.id !== assistantId || message.role !== "assistant") return message;
                  const nextText = message.text + event.text;
                  for (const url of localServerUrls(nextText)) {
                    if (!isSameOriginUrl(url)) openInBrowser(url, isMcpWebUi(url));
                  }
                  return { ...message, text: nextText };
                }),
              }));
            } else if (event.type === "thought") {
              retarget((thread) => ({
                ...thread,
                messages: thread.messages.map((message) =>
                  message.id === assistantId && message.role === "assistant"
                    ? { ...message, thought: (message.thought + event.text).slice(-800) }
                    : message,
                ),
              }));
            } else if (event.type === "tool") {
              retarget((thread) => ({
                ...thread,
                messages: thread.messages.map((message) => {
                  if (message.id !== assistantId || message.role !== "assistant") return message;
                  const known = message.steps.find((step) => step.id === event.id);
                  const urls =
                    event.urls && event.urls.length > 0
                      ? [...new Set([...(known?.urls ?? []), ...event.urls])]
                      : known?.urls;
                  for (const url of urls ?? []) {
                    if (!isSameOriginUrl(url)) openInBrowser(url, isMcpWebUi(url));
                  }
                  const step: ChatStep = known
                    ? {
                        ...known,
                        title: event.title ?? known.title,
                        kind: event.kind ?? known.kind,
                        status: event.status ?? known.status,
                        paths: event.paths.length > 0 ? event.paths : known.paths,
                        urls,
                      }
                    : {
                        id: event.id,
                        title: event.title || t("chat.tool"),
                        kind: event.kind || "other",
                        status: event.status || "in_progress",
                        paths: event.paths,
                        urls,
                      };
                  const steps = known
                    ? message.steps.map((item) => (item.id === step.id ? step : item))
                    : [...message.steps, step];
                  return { ...message, steps };
                }),
              }));
            } else if (event.type === "error") {
              throw new Error(event.message);
            }
          }
        }
      } catch (error) {
        const aborted = error instanceof DOMException && error.name === "AbortError";
        if (!aborted) toast.error(error instanceof Error ? error.message : t("error.chat"));
      } finally {
        abortRef.current.delete(box);
        busyRef.current.delete(box);
        retarget((thread) => ({
          ...thread,
          busy: false,
          messages: thread.messages.map((message) =>
            message.id === assistantId && message.role === "assistant"
              ? { ...message, pending: false }
              : message,
          ),
        }));
        if (haltRef.current.has(box)) {
          haltRef.current.delete(box);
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

  function send() {
    const origin = activeRef.current;
    const view = threads[origin];
    const typed = view?.draft.trim() ?? "";
    const rows = view?.commands ?? [];
    const stored = view?.command ?? null;
    const token = typed.match(/^\/([A-Za-z0-9_.:-]{1,64})(?=$|[\s\n])/)?.[1] ?? "";
    const byName = rows.filter((item) => item.name === token);
    const picked =
      (stored ? rows.find((item) => commandKey(item) === stored) : undefined) ??
      (byName.length === 1 ? byName[0] : undefined);
    if (!picked && byName.length > 1) {
      toast.message(t("error.dupCommand"));
      return;
    }
    const name = picked?.name ?? null;
    const typedCommand =
      name !== null &&
      (typed === `/${name}` || typed.startsWith(`/${name} `) || typed.startsWith(`/${name}\n`));
    const text = typedCommand ? typed : name ? `/${name}${typed ? ` ${typed}` : ""}` : typed;
    const skill = picked?.path || undefined;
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
    });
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
    });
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
    loadOptions,
    addPhotos,
    removePhoto,
    insert,
    send,
    stop,
    queue: active.queue,
    sendNow,
    removeQueued,
    openThread,
    createThread,
    removeThread,
    hydrateActive,
  };

  return <ChatContext.Provider value={model}>{children}</ChatContext.Provider>;
}

export function useChatModel() {
  const model = useContext(ChatContext);
  if (!model) throw new Error("Chat is not ready");
  return model;
}
