"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { preparePhoto, type PreparedPhoto } from "@/components/photos";
import { openInBrowser } from "@/lib/browser-open";
import type { SessionCommand, TranscriptMessage } from "@/lib/chat-record";
import { explicitPage, localServerUrls } from "@/lib/local-url";
import type { Catalog } from "@/lib/model-catalog";

type Assistant = {
  id: string;
  role: "assistant";
  text: string;
  thought: string;
  steps: ChatStep[];
  pending: boolean;
};

type UserMessage = { id: string; role: "user"; text: string; images: string[] };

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
  { id: "default", name: "Agent" },
  { id: "plan", name: "Plan" },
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
  openThread: (id: string, prompts: string[], replay?: TranscriptMessage[]) => void;
  createThread: () => Promise<void>;
  removeThread: (id: string) => Promise<void>;
};

const LIVE = "live";

function applyCatalog(thread: ThreadView, catalog: Catalog): ThreadView {
  if (thread.models.length > 0) return thread;
  const model = catalog.models.some((item) => item.id === catalog.model)
    ? catalog.model
    : (catalog.models[0]?.id ?? "");
  const effortOptions = catalog.efforts[model] ?? [];
  const effort = effortOptions.some((item) => item.value === catalog.effort)
    ? catalog.effort
    : (effortOptions[0]?.value ?? "");
  const configs: ChatConfig[] = [
    {
      id: "model",
      name: "Модель",
      currentValue: model,
      options: catalog.models.map((item) => ({ value: item.id, name: item.name })),
    },
  ];
  if (effortOptions.length > 0) {
    configs.push({
      id: "reasoning_effort",
      name: "Зусилля",
      currentValue: effort,
      options: effortOptions,
    });
  }
  if (catalog.fastModels.includes(model)) {
    configs.push({
      id: "fast",
      name: "Швидко",
      currentValue: catalog.fast,
      options: [
        { value: "false", name: "Звичайно" },
        { value: "true", name: "Швидко" },
      ],
    });
  }
  return {
    ...thread,
    models: catalog.models,
    configs,
    config: { ...thread.config, model, reasoning_effort: effort, fast: catalog.fast },
  };
}

const ChatContext = createContext<ChatModel | null>(null);

function messageFrom(row: TranscriptMessage): ChatMessage {
  if (row.role === "user") {
    return { id: crypto.randomUUID(), role: "user", text: row.text, images: [] };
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
    modeId: "default",
    modes: FALLBACK_MODES,
    configs: [],
    models: [],
    commands: [],
    command: null,
    config: {},
    busy: false,
  };
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const [activeId, setActiveId] = useState(LIVE);
  const [threads, setThreads] = useState<Record<string, ThreadView>>({
    [LIVE]: emptyThread(),
  });
  const activeRef = useRef(LIVE);
  const busyRef = useRef(new Set<string>());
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
    const withCatalog = catalogRef.current ? applyCatalog(thread, catalogRef.current) : thread;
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
      if (id !== "model" || !catalogRef.current) return { ...thread, config };
      const effortOptions = catalogRef.current.efforts[value] ?? [];
      const effort = effortOptions.some((item) => item.value === config.reasoning_effort)
        ? config.reasoning_effort
        : (effortOptions[0]?.value ?? "");
      config.reasoning_effort = effort;
      config.fast = catalogRef.current.fastModels.includes(value) ? config.fast || "false" : "false";
      const configs = thread.configs.flatMap((option) => {
        if (option.id === "reasoning_effort") {
          if (effortOptions.length === 0) return [];
          return [{ ...option, currentValue: effort, options: effortOptions }];
        }
        if (option.id === "fast" && !catalogRef.current?.fastModels.includes(value)) return [];
        return [option];
      });
      if (effortOptions.length > 0 && !configs.some((option) => option.id === "reasoning_effort")) {
        configs.push({
          id: "reasoning_effort",
          name: "Зусилля",
          currentValue: effort,
          options: effortOptions,
        });
      }
      if (
        catalogRef.current.fastModels.includes(value) &&
        !configs.some((option) => option.id === "fast")
      ) {
        configs.push({
          id: "fast",
          name: "Швидко",
          currentValue: "false",
          options: [
            { value: "false", name: "Звичайно" },
            { value: "true", name: "Швидко" },
          ],
        });
      }
      return { ...thread, config, configs };
    });
  }

  function withSetup(
    thread: ThreadView,
    setup: { modes?: ChatMode[]; configs?: ChatConfig[]; models?: ChatModelInfo[]; commands?: SessionCommand[] },
  ): ThreadView {
    const configs = setup.configs && setup.configs.length > 0 ? setup.configs : thread.configs;
    const commands =
      setup.commands && setup.commands.length > 0
        ? mergeCommands(thread.commands, setup.commands)
        : thread.commands;
    const config = { ...thread.config };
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
      if (!response.ok) throw new Error(body.error || "Не вдалося прочитати режими");
      patch(origin, (thread) => withSetup(thread, body));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Не вдалося прочитати режими");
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
    if (files.length > picked.length) toast.error("Можна додати щонайбільше 4 фото");
    if (picked.length === 0) return;

    void (async () => {
      const prepared: PreparedPhoto[] = [];
      for (const file of picked) {
        try {
          prepared.push(await preparePhoto(file));
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Не вдалося додати фото");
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

  function withReplay(thread: ThreadView, replay: TranscriptMessage[]) {
    const replayHas = replay.some((message) => message.role === "assistant" && message.text.trim());
    const has = thread.messages.some((message) => message.role === "assistant" && message.text.trim());
    if (!replayHas || has || thread.busy) return thread;
    return { ...thread, messages: replay.map(messageFrom) };
  }

  function openThread(id: string, prompts: string[], replay: TranscriptMessage[] = []) {
    activeRef.current = id;
    setActiveId(id);
    setThreads((current) => {
      const existing = current[id];
      if (!existing) return { ...current, [id]: fresh(prompts, replay) };
      return { ...current, [id]: withReplay(existing, replay) };
    });
  }

  async function removeThread(id: string) {
    const response = await fetch("/api/threads", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) throw new Error(body.error || "Не вдалося видалити");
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
    void fetch("/api/catalog")
      .then((response) => response.json())
      .then((catalog: Catalog) => {
        if (cancelled || !catalog.models?.length) return;
        catalogRef.current = catalog;
        setThreads((current) => {
          const next: Record<string, ThreadView> = {};
          for (const [id, thread] of Object.entries(current)) next[id] = applyCatalog(thread, catalog);
          return next;
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/threads", { cache: "no-store" })
      .then((response) => response.json())
      .then((body: { threads?: { id: string; prompts: string[]; messages?: TranscriptMessage[] }[] }) => {
        if (cancelled) return;
        const latest = body.threads?.[0];
        if (!latest || activeRef.current !== LIVE) return;
        activeRef.current = latest.id;
        setActiveId(latest.id);
        setThreads((current) => {
          const replay = latest.messages ?? [];
          const existing = current[latest.id];
          if (!existing) return { ...current, [latest.id]: fresh(latest.prompts, replay) };
          const replayHas = replay.some((message) => message.role === "assistant" && message.text.trim());
          const has = existing.messages.some((message) => message.role === "assistant" && message.text.trim());
          if (!replayHas || has || existing.busy) return current;
          return {
            ...current,
            [latest.id]: { ...existing, messages: replay.map(messageFrom) },
          };
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      void fetch("/api/threads", { cache: "no-store" })
        .then((response) => response.json())
        .then((body: { threads?: { id: string; prompts: string[]; messages?: TranscriptMessage[] }[] }) => {
          const remote = body.threads?.find((thread) => thread.id === activeRef.current);
          if (!remote) return;
          setThreads((current) => {
            const view = current[remote.id];
            if (!view) return current;
            const replay = remote.messages ?? [];
            const remoteAssist = replay.filter((message) => message.role === "assistant" && message.text.trim()).length;
            const localAssist = view.messages.filter((message) => message.role === "assistant" && message.text.trim()).length;
            if (!view.busy && remoteAssist > localAssist) {
              return { ...current, [remote.id]: { ...view, messages: replay.map(messageFrom) } };
            }
            const known = view.messages.filter((message) => message.role === "user").map((message) => message.text);
            if (remote.prompts.length <= known.length) return current;
            const samePrefix = remote.prompts.slice(0, known.length).every((prompt, index) => prompt === known[index]);
            if (!samePrefix) return current;
            const added = remote.prompts.slice(known.length).map((text) => ({
              id: crypto.randomUUID(),
              role: "user" as const,
              text,
              images: [] as string[],
            }));
            return {
              ...current,
              [remote.id]: { ...view, messages: [...view.messages, ...added] },
            };
          });
        })
        .catch(() => undefined);
    }, 3000);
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
      throw new Error(body.error || "Не вдалося відкрити тред");
    }
    activeRef.current = body.id;
    setActiveId(body.id);
    setThreads((current) => ({ ...current, [body.id!]: fresh() }));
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
      toast.message("Є кілька команд з таким ім'ям. Обери Cursor або Grok зі списку.");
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
    const modeId = view?.modeId ?? "default";
    const config = view?.config ?? {};
    if (!view || view.busy || busyRef.current.has(origin) || (text.length === 0 && photos.length === 0)) {
      return;
    }
    busyRef.current.add(origin);

    const assistantId = crypto.randomUUID();
    patch(origin, (thread) => ({
      ...thread,
      draft: "",
      photos: [],
      command: null,
      busy: true,
      messages: [
        ...thread.messages,
        { id: crypto.randomUUID(), role: "user", text, images: photos.map((photo) => photo.src) },
        { id: assistantId, role: "assistant", text: "", thought: "", steps: [], pending: true },
      ],
    }));

    let box = origin;
    const retarget = (update: (thread: ThreadView) => ThreadView) => patch(box, update);

    void (async () => {
      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text,
            skill,
            threadId: origin === LIVE ? undefined : origin,
            modeId,
            config,
            images: photos.map((photo) => ({ mimeType: photo.mimeType, data: photo.data })),
          }),
        });
        if (!response.ok) {
          let message = "Не вдалося відкрити чат";
          try {
            const body = (await response.json()) as { error?: string };
            if (body.error) message = body.error;
          } catch {
            message = "Не вдалося відкрити чат";
          }
          throw new Error(message);
        }
        if (!response.body) throw new Error("Не вдалося відкрити чат");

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
              box = nextId;
              if (event.forked) {
                toast.message("Цей чат відкритий у терміналі. Повідомлення відкрило новий чат.");
              }
            } else if (event.type === "text") {
              retarget((thread) => ({
                ...thread,
                messages: thread.messages.map((message) => {
                  if (message.id !== assistantId || message.role !== "assistant") return message;
                  const text = message.text + event.text;
                  for (const url of localServerUrls(text)) openInBrowser(url, false);
                  return { ...message, text };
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
                  for (const url of urls ?? []) openInBrowser(url, false);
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
                        title: event.title || "інструмент",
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
        toast.error(error instanceof Error ? error.message : "Помилка чату");
      } finally {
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
      }
    })();
  }

  const active = threads[activeId] ?? emptyThread();
  const model: ChatModel = {
    activeId,
    messages: active.messages,
    draft: active.draft,
    photos: active.photos,
    modeId: active.modeId,
    modes: active.modes,
    configs: active.configs,
    models: active.models,
    commands: active.commands,
    command: active.command,
    config: active.config,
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
    openThread,
    createThread,
    removeThread,
  };

  return <ChatContext.Provider value={model}>{children}</ChatContext.Provider>;
}

export function useChatModel() {
  const model = useContext(ChatContext);
  if (!model) throw new Error("Чат ще не готовий");
  return model;
}
