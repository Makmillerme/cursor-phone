"use client";

import { ArrowDownIcon, ArrowUpIcon, CopyIcon, FileIcon, PencilIcon, RotateCcwIcon, XIcon } from "lucide-react";
import { Fragment, memo, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { AskPrompt, PermissionChip, PlanPrompt, TodosPanel } from "@/components/acp-prompts";
import { AssistantMessage } from "@/components/assistant-message";
import { useChatModel, type AcpPlanPrompt, type ChatMessage, type ChatMode } from "@/components/chat-model";
import { useI18n } from "@/components/i18n-provider";
import { Composer } from "@/components/composer";
import type { PreparedPhoto } from "@/components/photos";
import { prepareAttachment } from "@/components/photos";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ImagePreviewDialog } from "@/components/image-preview-dialog";
import { ChatInlineText } from "@/lib/chat-rich-text";

const NEAR_BOTTOM_PX = 64;

function modeLabel(mode: ChatMode, t: (key: "mode.agent" | "mode.plan" | "mode.ask" | "mode.debug" | "mode.multitask") => string) {
  if (mode.id === "plan") return t("mode.plan");
  if (mode.id === "ask") return t("mode.ask");
  if (mode.id === "debug") return t("mode.debug");
  if (mode.id === "multitask") return t("mode.multitask");
  if (mode.id === "agent") return t("mode.agent");
  const named = mode.name?.trim();
  if (named) return named;
  return mode.id;
}

function composerModes(
  modes: ChatMode[],
  t: (key: "mode.agent" | "mode.plan" | "mode.ask" | "mode.debug" | "mode.multitask") => string,
) {
  const seen = new Set<string>();
  const rows: { id: string; label: string }[] = [];
  for (const mode of modes) {
    const label = modeLabel(mode, t);
    const key = label.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    rows.push({ id: mode.id, label });
  }
  return rows;
}

function formatSentAt(at: number, locale: string) {
  try {
    return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(at));
  } catch {
    const date = new Date(at);
    const dd = String(date.getDate()).padStart(2, "0");
    const mm = String(date.getMonth() + 1).padStart(2, "0");
    const yyyy = date.getFullYear();
    const hh = String(date.getHours()).padStart(2, "0");
    const min = String(date.getMinutes()).padStart(2, "0");
    return `${dd}.${mm}.${yyyy}, ${hh}:${min}`;
  }
}

type UserChatMessage = Extract<ChatMessage, { role: "user" }>;

const ChatMessageList = memo(function ChatMessageList({
  messages,
  emptyLabel,
  editingId,
  commands,
  beginEdit,
  restoreByUserId,
  onRestore,
  onPreviewImage,
  editLabel,
  copyLabel,
  restoreLabel,
  planPrompt,
  onPlanDone,
  onPlanBuild,
  hasMoreOlder,
  loadEarlierLabel,
  onLoadEarlier,
}: {
  messages: ChatMessage[];
  emptyLabel: string;
  editingId: string | null;
  commands: ReturnType<typeof useChatModel>["commands"];
  beginEdit: (message: UserChatMessage) => void;
  restoreByUserId: Map<string, string>;
  onRestore: (turnId: string) => void;
  onPreviewImage: (next: { src: string; title?: string }) => void;
  editLabel: string;
  copyLabel: string;
  restoreLabel: string;
  planPrompt: AcpPlanPrompt | null;
  onPlanDone: () => void;
  onPlanBuild: () => void;
  hasMoreOlder: boolean;
  loadEarlierLabel: string;
  onLoadEarlier: () => void;
}) {
  const { t, locale } = useI18n();
  const slashCommands = useMemo(
    () => commands.map((item) => item.name).filter(Boolean),
    [commands],
  );
  async function copyUserMessage(message: UserChatMessage) {
    const time =
      typeof message.startedAt === "number" && message.startedAt > 0
        ? formatSentAt(message.startedAt, locale)
        : "";
    const parts = [message.text.trim(), time].filter(Boolean);
    const payload = parts.join(String.fromCharCode(10) + String.fromCharCode(10));
    if (!payload) {
      toast.message(t("chat.copyFail"));
      return;
    }
    try {
      await navigator.clipboard.writeText(payload);
      toast.success(t("chat.copyOk"));
    } catch {
      toast.error(t("chat.copyFail"));
    }
  }
  const planAnchorMissing =
    Boolean(planPrompt) &&
    Boolean(planPrompt?.afterMessageId) &&
    !messages.some((message) => message.id === planPrompt?.afterMessageId);
  const planCard = planPrompt ? (
    <PlanPrompt
      open
      requestId={planPrompt.requestId}
      name={planPrompt.name}
      overview={planPrompt.overview}
      plan={planPrompt.plan}
      todos={planPrompt.todos}
      relativePath={planPrompt.relative}
      built={Boolean(planPrompt.built)}
      onDone={onPlanDone}
      onBuild={onPlanBuild}
    />
  ) : null;
  return (
    <>
      {hasMoreOlder ? (
        <div className="flex justify-center pb-1">
          <Button type="button" size="sm" variant="ghost" className="rounded-full text-xs text-muted-foreground" onClick={onLoadEarlier}>
            {loadEarlierLabel}
          </Button>
        </div>
      ) : null}
      {messages.length === 0 ? (
        <p className="px-2 py-16 text-center text-sm text-muted-foreground">{emptyLabel}</p>
      ) : null}
      {messages.length === 0 && planCard ? planCard : null}
      {messages.map((message, index) => {
        const showPlanAfter =
          Boolean(planCard) &&
          (planPrompt?.afterMessageId
            ? planPrompt.afterMessageId === message.id ||
              (planAnchorMissing && index === messages.length - 1)
            : index === messages.length - 1);
        const bubble =
        message.role === "user" ? (
          editingId === message.id ? (
            <div data-chat-msg className="flex justify-end">
              <div className="flex max-w-[88%] min-w-0 flex-col items-end gap-2 opacity-55">
                {message.images.length > 0 ? (
                  <div
                    data-h-scroll
                    className="ml-auto flex w-max max-w-full min-w-0 flex-nowrap gap-2 overflow-x-auto overscroll-x-contain [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                    style={{ touchAction: "pan-x pan-y" }}
                  >
                    {message.images.map((src, imageIndex) => (
                      <div
                        key={`${message.id}-edit-${imageIndex}`}
                        className="h-28 w-[5.25rem] shrink-0 overflow-hidden rounded-xl border border-border/70"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={src} alt="" className="size-full object-cover object-top" draggable={false} />
                      </div>
                    ))}
                  </div>
                ) : null}
                {message.text ? (
                  <p className="max-w-full rounded-2xl border border-primary/35 bg-secondary px-3.5 py-2.5 text-[15px] leading-6 wrap-anywhere whitespace-pre-wrap text-secondary-foreground">
                    <ChatInlineText text={message.text} slashCommands={slashCommands} />
                  </p>
                ) : (
                  <p className="rounded-2xl border border-primary/35 bg-secondary px-3.5 py-2.5 text-[13px] text-muted-foreground">
                    {editLabel}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div data-chat-msg className="flex justify-end">
              <div className="flex max-w-[88%] min-w-0 flex-col items-end gap-2">
                {message.images.length > 0 ? (
                  <div
                    data-h-scroll
                    className="ml-auto flex w-max max-w-full min-w-0 flex-nowrap gap-2 overflow-x-auto overscroll-x-contain [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                    style={{ touchAction: "pan-x pan-y" }}
                  >
                    {message.images.map((src, imageIndex) => (
                      <button
                        key={`${message.id}-${imageIndex}`}
                        type="button"
                        className="h-28 w-[5.25rem] shrink-0 overflow-hidden rounded-xl border border-border/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() =>
                          onPreviewImage({
                            src,
                            title: message.files[imageIndex] || `image-${imageIndex + 1}`,
                          })
                        }
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={src} alt="" className="size-full object-cover object-top" draggable={false} />
                      </button>
                    ))}
                  </div>
                ) : null}
                {message.files.length > 0 ? (
                  <div
                    data-h-scroll
                    className="ml-auto flex w-max max-w-full min-w-0 flex-nowrap gap-1 overflow-x-auto overscroll-x-contain [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                    style={{ touchAction: "pan-x pan-y" }}
                  >
                    {message.files.map((name) => (
                      <Badge key={name} variant="secondary" className="max-w-40 shrink-0 gap-1">
                        <FileIcon />
                        <span className="truncate">{name}</span>
                      </Badge>
                    ))}
                  </div>
                ) : null}
                <div className="flex max-w-full flex-col items-end gap-1">
                  <div className="flex max-w-full items-end gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className="shrink-0 text-muted-foreground"
                      onClick={() => void copyUserMessage(message)}
                    >
                      <CopyIcon className="size-3.5" />
                      <span className="sr-only">{copyLabel}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className="shrink-0 text-muted-foreground"
                      onClick={() => beginEdit(message)}
                    >
                      <PencilIcon className="size-3.5" />
                      <span className="sr-only">{editLabel}</span>
                    </Button>
                    {message.text ? (
                      <p className="max-w-full rounded-2xl bg-secondary px-3.5 py-2.5 text-[15px] leading-6 wrap-anywhere whitespace-pre-wrap text-secondary-foreground">
                        <ChatInlineText text={message.text} slashCommands={slashCommands} />
                      </p>
                    ) : null}
                  </div>
                  {restoreByUserId.has(message.id) ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      className="gap-1 text-xs"
                      onClick={() => onRestore(restoreByUserId.get(message.id) || "")}
                    >
                      <RotateCcwIcon className="size-3" />
                      {restoreLabel}
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          )
        ) : (
          <AssistantMessage message={message} />
        );
        return (
          <Fragment key={message.id}>
            {bubble}
            {showPlanAfter ? planCard : null}
          </Fragment>
        );
      })}
    </>
  );
});

export function ChatScreen({ visible = true }: { visible?: boolean }) {
  const {
    activeId,
    messages,
    draft,
    photos,
    modeId,
    modes,
    configs,
    models,
    commands,
    command,
    config,
    busy,
    queue,
    stop,
    sendNow,
    removeQueued,
    setDraft,
    setMode,
    setCommand,
    setConfig,
    pickConfig,
    addPhotos,
    removePhoto,
    setDraftCaret,
    send,
    buildPlan,
    editAndResend,
    hydrateActive,
    hasMoreOlder,
    loadEarlierMessages,
    askPrompt,
    planPrompt,
    permissionPrompt,
    todos,
    tasks,
    clearAsk,
    clearPlan,
    clearPermission,
  } = useChatModel();
  const { t } = useI18n();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const programmaticScrollRef = useRef(false);
  const touchingRef = useRef(false);
  const [stickToBottom, setStickToBottom] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [editPhotos, setEditPhotos] = useState<PreparedPhoto[]>([]);
  const [editModeId, setEditModeId] = useState(modeId);
  const [editConfig, setEditConfig] = useState(config);
  const [editConfigs, setEditConfigs] = useState(configs);
  const [editModels, setEditModels] = useState(models);
  const [editCommand, setEditCommand] = useState<string | null>(null);
  const editComposerRef = useRef<HTMLDivElement>(null);
  const [checkpointTurns, setCheckpointTurns] = useState<Set<string>>(new Set());
  const [restoreTurnId, setRestoreTurnId] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [previewImage, setPreviewImage] = useState<{ src: string; title?: string } | null>(null);

  const restoreByUserId = useMemo(() => {
    const map = new Map<string, string>();
    for (let index = 0; index < messages.length - 1; index += 1) {
      const user = messages[index];
      const next = messages[index + 1];
      if (user.role !== "user" || next.role !== "assistant") continue;
      if (checkpointTurns.has(next.id)) map.set(user.id, next.id);
    }
    return map;
  }, [messages, checkpointTurns]);

  function measureNearBottom() {
    const scroller = scrollerRef.current;
    if (!scroller) return true;
    const distance = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    return distance < NEAR_BOTTOM_PX;
  }

  function onScroll() {
    if (programmaticScrollRef.current) return;
    const next = measureNearBottom();
    stickRef.current = next;
    setStickToBottom(next);
  }

  function scrollToBottom() {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    programmaticScrollRef.current = true;
    scroller.scrollTop = scroller.scrollHeight;
    requestAnimationFrame(() => {
      programmaticScrollRef.current = false;
    });
  }

  function jumpToBottom() {
    stickRef.current = true;
    setStickToBottom(true);
    scrollToBottom();
  }

  function stickIfNeeded() {
    if (!stickRef.current || touchingRef.current) return;
    scrollToBottom();
  }

  async function hydrateEditPhoto(src: string, id: string, name: string): Promise<PreparedPhoto> {
    if (src.includes(",")) {
      const [header, data = ""] = src.split(",");
      const mimeType = header.match(/data:([^;]+)/)?.[1] || "image/png";
      return { id, src, name, mimeType, data };
    }
    try {
      const response = await fetch(src);
      const blob = await response.blob();
      const mimeType = blob.type || "image/png";
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(reader.error ?? new Error("read failed"));
        reader.readAsDataURL(blob);
      });
      const data = dataUrl.includes(",") ? dataUrl.split(",")[1] ?? "" : "";
      return { id, src: dataUrl || src, name, mimeType, data };
    } catch {
      return { id, src, name, mimeType: "image/png", data: "" };
    }
  }

  function beginEdit(message: Extract<(typeof messages)[number], { role: "user" }>) {
    setEditingId(message.id);
    setEditDraft(message.text);
    const placeholders = message.images.map((src, index) => ({
      id: `edit-img-${message.id}-${index}`,
      src,
      name: message.files[index] || `image-${index + 1}`,
      mimeType: "image/png",
      data: src.includes(",") ? src.split(",")[1] ?? "" : "",
    }));
    setEditPhotos(placeholders);
    void Promise.all(
      message.images.map((src, index) =>
        hydrateEditPhoto(src, `edit-img-${message.id}-${index}`, message.files[index] || `image-${index + 1}`),
      ),
    ).then((hydrated) => {
      setEditPhotos((current) => {
        // Only apply if still editing the same bubble.
        if (current.length !== hydrated.length) return current;
        if (!current.every((photo, i) => photo.id === hydrated[i]?.id)) return current;
        return hydrated;
      });
    });
    setEditModeId(modeId);
    setEditConfig(config);
    setEditConfigs(configs);
    setEditModels(models);
    setEditCommand(null);
    // Docked footer edit composer — focus after paint; pinShell keeps it above the keyboard.
    window.requestAnimationFrame(() => {
      const field = editComposerRef.current?.querySelector("textarea, [contenteditable='true']");
      if (field instanceof HTMLElement) field.focus();
    });
  }

  function onEditConfig(id: string, value: string) {
    const picked = pickConfig({ ...editConfig, [id]: value });
    setEditConfig(picked.config);
    setEditConfigs(picked.configs);
    setEditModels(picked.models);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditDraft("");
    setEditPhotos([]);
    setEditCommand(null);
  }

  function handleStop() {
    // Freeze the in-flight assistant reply in place — do not open edit composer.
    stop();
  }

  async function attachEditPhotos(files: FileList) {
    const room = 5 - editPhotos.length;
    if (room <= 0) {
      toast.error(t("error.photos"));
      return;
    }
    const prepared: PreparedPhoto[] = [];
    const picked = [...files].slice(0, room);
    for (const file of picked) {
      try {
        prepared.push(await prepareAttachment(file));
      } catch (error) {
        toast.error(error instanceof Error ? error.message : t("error.addPhoto"));
      }
    }
    if (prepared.length) setEditPhotos((current) => [...current, ...prepared].slice(0, 5));
  }

  function submitEdit() {
    if (!editingId) return;
    const text = editDraft.trim();
    if (!text && editPhotos.length === 0) return;
    const rows = commands;
    const token = text.match(/^\/([A-Za-z0-9_.:-]{1,64})(?=$|[\s\n])/)?.[1] ?? "";
    const byName = rows.filter((item) => item.name === token);
    const picked =
      (editCommand ? rows.find((item) => (item.id || `${item.source || "session"}:${item.name}`) === editCommand) : undefined) ??
      (byName.length === 1 ? byName[0] : undefined);
    editAndResend(editingId, {
      text,
      photos: editPhotos,
      modeId: editModeId,
      config: editConfig,
      skill: picked?.path || undefined,
    });
    cancelEdit();
  }

  useEffect(() => {
    cancelEdit();
  }, [activeId]);

  useEffect(() => {
    if (!activeId || activeId === "live") {
      setCheckpointTurns(new Set());
      return;
    }
    let cancelled = false;
    void fetch(`/api/checkpoints?threadId=${encodeURIComponent(activeId)}`, { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json()) as { turns?: { turnId?: string }[] };
        if (cancelled) return;
        setCheckpointTurns(new Set((body.turns ?? []).map((row) => row.turnId).filter(Boolean) as string[]));
      })
      .catch(() => {
        if (!cancelled) setCheckpointTurns(new Set());
      });
    return () => {
      cancelled = true;
    };
  }, [activeId, messages.length, busy]);

  async function confirmRestore() {
    if (!restoreTurnId || !activeId || activeId === "live") return;
    setRestoring(true);
    try {
      const response = await fetch("/api/checkpoints", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "restore", threadId: activeId, turnId: restoreTurnId }),
      });
      const body = (await response.json()) as { error?: string; restored?: string[] };
      if (!response.ok) throw new Error(body.error || t("chat.restoreFail"));
      const count = body.restored?.length ?? 0;
      if (count === 0) toast.message(t("chat.restoreEmpty"));
      else toast.success(`${t("chat.restoreOk")} (${count})`);
      window.dispatchEvent(
        new CustomEvent("cursor-mobile-files-restored", { detail: { paths: body.restored ?? [] } }),
      );
      setRestoreTurnId(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("chat.restoreFail"));
    } finally {
      setRestoring(false);
    }
  }

  useEffect(() => {
    if (!editingId) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (editComposerRef.current?.contains(target)) return;
      if (target.closest("[data-slot='sheet-content'], [data-slot='sheet-overlay'], [data-slot='dialog-content'], [data-slot='dialog-overlay']")) {
        return;
      }
      cancelEdit();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [editingId]);

  useEffect(() => {
    stickRef.current = true;
    setStickToBottom(true);
    scrollToBottom();
  }, [activeId]);

  useEffect(() => {
    stickIfNeeded();
  }, [messages, editingId]);

  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const observer = new ResizeObserver(() => stickIfNeeded());
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    // Returning to Chat keeps place unless stick is already on.
    const frame = requestAnimationFrame(() => stickIfNeeded());
    void hydrateActive();
    return () => cancelAnimationFrame(frame);
  }, [visible, hydrateActive, activeId]);

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden">
      {/* When Plan card is open it already lists todos — skip sticky duplicate. */}
      <TodosPanel todos={planPrompt ? [] : todos} />
      {(() => {
        if (planPrompt) return null;
        const liveTasks = tasks.filter((task) => {
          const status = (task.status || "task").toLowerCase();
          return status !== "completed" && status !== "done" && status !== "cancelled";
        });
        if (liveTasks.length === 0) return null;
        return (
          <div className="border-b border-border px-3 py-2">
            <ul className="flex flex-col gap-1">
              {liveTasks.map((task) => (
                <li key={task.id} className="min-w-0 text-xs text-muted-foreground wrap-anywhere">
                  [{task.status || "task"}] {task.description || task.prompt || task.id}
                </li>
              ))}
            </ul>
          </div>
        );
      })()}
      {permissionPrompt ? (
        <PermissionChip
          requestId={permissionPrompt.requestId}
          title={permissionPrompt.title}
          options={permissionPrompt.options}
          onDone={clearPermission}
        />
      ) : null}
      <AskPrompt
        open={Boolean(askPrompt)}
        requestId={askPrompt?.requestId ?? 0}
        title={askPrompt?.title}
        questions={askPrompt?.questions ?? []}
        onDone={clearAsk}
      />
      <div
        ref={scrollerRef}
        onScroll={onScroll}
        onTouchStart={() => {
          touchingRef.current = true;
        }}
        onTouchEnd={() => {
          touchingRef.current = false;
          onScroll();
        }}
        onTouchCancel={() => {
          touchingRef.current = false;
          onScroll();
        }}
        data-chat-scroll
        className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain"
      >
        <div ref={contentRef} className="flex min-w-0 flex-col gap-5 px-4 py-5">
          <ChatMessageList
            messages={messages}
            emptyLabel={t("chat.new")}
            editingId={editingId}
            commands={commands}
            beginEdit={beginEdit}
            restoreByUserId={restoreByUserId}
            onRestore={(turnId) => setRestoreTurnId(turnId || null)}
            onPreviewImage={setPreviewImage}
            editLabel={t("chat.edit")}
            copyLabel={t("chat.copy")}
            restoreLabel={t("chat.restoreFiles")}
            planPrompt={planPrompt}
            onPlanDone={clearPlan}
            onPlanBuild={() => {
              buildPlan({ path: planPrompt?.relative });
              // Build prompt always appends at thread end (runPrompt / queue), not beside the mid-chat card.
              jumpToBottom();
              requestAnimationFrame(() => jumpToBottom());
            }}
            hasMoreOlder={hasMoreOlder}
            loadEarlierLabel={t("chat.loadEarlier")}
            onLoadEarlier={() => void loadEarlierMessages()}
          />
        </div>
      </div>
      {queue.length > 0 ? (
        <div className="flex flex-col gap-1 border-t px-3 py-2">
          {queue.map((item) => (
            <div key={item.id} className="flex items-center gap-1">
              <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{item.text}</p>
              <Button type="button" size="xs" variant="secondary" onClick={() => sendNow(item.id)}>
                {t("chat.now")}
              </Button>
              <Button type="button" size="icon-xs" variant="ghost" onClick={() => removeQueued(item.id)}>
                <XIcon />
                <span className="sr-only">{t("chat.removeQueued")}</span>
              </Button>
            </div>
          ))}
        </div>
      ) : null}
      <Dialog open={Boolean(restoreTurnId)} onOpenChange={(open) => !open && setRestoreTurnId(null)}>
        <DialogContent showCloseButton={false} className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("chat.restoreFiles")}</DialogTitle>
            <DialogDescription>{t("chat.restoreConfirm")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={restoring} onClick={() => setRestoreTurnId(null)}>
              {t("files.cancel")}
            </Button>
            <Button type="button" disabled={restoring} onClick={() => void confirmRestore()}>
              {t("chat.restoreFiles")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ImagePreviewDialog
        src={previewImage?.src ?? null}
        title={previewImage?.title ?? null}
        open={Boolean(previewImage)}
        onOpenChange={(next) => {
          if (!next) setPreviewImage(null);
        }}
      />
      <div className="relative z-20 flex shrink-0 flex-col">
        {!stickToBottom ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-full z-30 mb-1 flex justify-center">
            <Button
              type="button"
              size="sm"
              variant="outline"
              tabIndex={-1}
              className="pointer-events-auto gap-1 rounded-full border-border/50 bg-background/80 text-foreground shadow-md backdrop-blur-md hover:bg-background/90"
              onPointerDown={(event) => {
                // Keep soft keyboard / composer focus — only scroll the transcript.
                event.preventDefault();
              }}
              onClick={jumpToBottom}
            >
              <ArrowDownIcon className="size-3.5" />
              {t("chat.jumpBottom")}
            </Button>
          </div>
        ) : null}
        <div
          ref={editComposerRef}
          {...(editingId ? { "data-edit-composer": true } : {})}
          className="relative bg-transparent"
        >
          <Composer
            key={editingId ? `edit-${editingId}` : "compose"}
            value={editingId ? editDraft : draft}
            onChange={editingId ? setEditDraft : setDraft}
            onSubmit={editingId ? submitEdit : send}
            onStop={editingId ? undefined : handleStop}
            busy={editingId ? false : busy}
            canSend={
              editingId
                ? editDraft.trim().length > 0 || editPhotos.length > 0 || editCommand !== null
                : draft.trim().length > 0 || photos.length > 0 || command !== null
            }
            photos={editingId ? editPhotos : photos}
            modes={composerModes(modes, t)}
            modeId={editingId ? editModeId : modeId}
            configs={editingId ? editConfigs : configs}
            models={editingId ? editModels : models}
            commands={commands}
            command={editingId ? editCommand : command}
            values={editingId ? editConfig : config}
            onMode={editingId ? setEditModeId : setMode}
            onCommand={editingId ? setEditCommand : setCommand}
            onCaret={editingId ? undefined : setDraftCaret}
            onConfig={editingId ? onEditConfig : setConfig}
            onAttach={editingId ? (files) => void attachEditPhotos(files) : addPhotos}
            onRemove={
              editingId
                ? (id) => setEditPhotos((current) => current.filter((photo) => photo.id !== id))
                : removePhoto
            }
            onPreviewPhoto={(photo) => setPreviewImage({ src: photo.src, title: photo.name })}
            placeholder={t("chat.placeholder")}
            label={t("chat.send")}
            icon={<ArrowUpIcon />}
          />
        </div>
      </div>
    </div>
  );
}
