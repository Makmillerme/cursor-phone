"use client";

import { ArrowUpIcon, FileIcon, PencilIcon, RotateCcwIcon, XIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { AskPrompt, PermissionChip, PlanPrompt, TodosPanel } from "@/components/acp-prompts";
import { AssistantMessage } from "@/components/assistant-message";
import { useChatModel, type ChatMode } from "@/components/chat-model";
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
import { ChatInlineText } from "@/lib/chat-rich-text";

function modeLabel(mode: ChatMode, t: (key: "mode.agent" | "mode.plan" | "mode.ask" | "mode.debug" | "mode.multitask") => string) {
  if (mode.id === "plan") return t("mode.plan");
  if (mode.id === "ask") return t("mode.ask");
  if (mode.id === "debug") return t("mode.debug");
  if (mode.id === "multitask") return t("mode.multitask");
  return t("mode.agent");
}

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
    send,
    editAndResend,
    hydrateActive,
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
  const stickRef = useRef(true);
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

  function onScroll() {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const distance = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    stickRef.current = distance < 80;
  }

  function beginEdit(message: Extract<(typeof messages)[number], { role: "user" }>) {
    setEditingId(message.id);
    setEditDraft(message.text);
    setEditPhotos(
      message.images.map((src, index) => ({
        id: `edit-img-${message.id}-${index}`,
        src,
        name: message.files[index] || `image-${index + 1}`,
        mimeType: "image/png",
        data: src.includes(",") ? src.split(",")[1] ?? "" : "",
      })),
    );
    setEditModeId(modeId);
    setEditConfig(config);
    setEditConfigs(configs);
    setEditModels(models);
    setEditCommand(null);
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
    stop();
    const lastUser = [...messages].reverse().find((message) => message.role === "user");
    if (lastUser && lastUser.role === "user") beginEdit(lastUser);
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
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [activeId]);

  useEffect(() => {
    if (!stickRef.current) return;
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [messages, editingId]);

  useEffect(() => {
    const stick = () => {
      if (!stickRef.current) return;
      const scroller = scrollerRef.current;
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    };
    const scroller = scrollerRef.current;
    const observer = scroller ? new ResizeObserver(stick) : null;
    observer?.observe(scroller!);
    window.visualViewport?.addEventListener("resize", stick);
    return () => {
      observer?.disconnect();
      window.visualViewport?.removeEventListener("resize", stick);
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    stickRef.current = true;
    const frame = requestAnimationFrame(() => {
      const scroller = scrollerRef.current;
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    });
    void hydrateActive();
    return () => cancelAnimationFrame(frame);
  }, [visible, hydrateActive, activeId]);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden">
      <TodosPanel todos={todos} />
      {tasks.length > 0 ? (
        <div className="border-b border-border px-3 py-2">
          <ul className="flex flex-col gap-1">
            {tasks.map((task) => (
              <li key={task.id} className="text-xs text-muted-foreground">
                [{task.status || "task"}] {task.description || task.prompt || task.id}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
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
      <PlanPrompt
        open={Boolean(planPrompt)}
        requestId={planPrompt?.requestId ?? 0}
        name={planPrompt?.name}
        overview={planPrompt?.overview}
        plan={planPrompt?.plan ?? ""}
        todos={planPrompt?.todos ?? []}
        onDone={clearPlan}
      />
      <div
        ref={scrollerRef}
        onScroll={onScroll}
        className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain"
      >
        <div className="flex min-w-0 flex-col gap-5 px-4 py-5">
          {messages.length === 0 ? (
            <p className="px-2 py-16 text-center text-sm text-muted-foreground">{t("chat.new")}</p>
          ) : null}
          {messages.map((message) =>
            message.role === "user" ? (
              editingId === message.id ? (
                <div key={message.id} className="flex justify-end">
                  <div ref={editComposerRef} data-edit-composer className="w-full max-w-[95%]">
                    <Composer
                      compact
                      value={editDraft}
                      onChange={setEditDraft}
                      onSubmit={submitEdit}
                      busy={false}
                      canSend={editDraft.trim().length > 0 || editPhotos.length > 0 || editCommand !== null}
                      photos={editPhotos}
                      modes={modes.map((mode) => ({ id: mode.id, label: modeLabel(mode, t) }))}
                      modeId={editModeId}
                      configs={editConfigs}
                      models={editModels}
                      commands={commands}
                      command={editCommand}
                      values={editConfig}
                      onMode={setEditModeId}
                      onCommand={setEditCommand}
                      onConfig={onEditConfig}
                      onAttach={(files) => void attachEditPhotos(files)}
                      onRemove={(id) => setEditPhotos((current) => current.filter((photo) => photo.id !== id))}
                      placeholder={t("chat.placeholder")}
                      label={t("chat.send")}
                      icon={<ArrowUpIcon />}
                    />
                  </div>
                </div>
              ) : (
                <div key={message.id} className="flex justify-end">
                  <div className="flex max-w-[88%] min-w-0 flex-col items-end gap-2">
                    {message.images.length > 0 ? (
                      <div className="flex flex-wrap justify-end gap-2">
                        {message.images.map((src, index) => (
                          <img
                            key={`${message.id}-${index}`}
                            src={src}
                            alt=""
                            className="h-24 w-24 rounded-xl object-cover"
                          />
                        ))}
                      </div>
                    ) : null}
                    {message.files.length > 0 ? (
                      <div className="flex flex-wrap justify-end gap-1">
                        {message.files.map((name) => (
                          <Badge key={name} variant="secondary" className="max-w-full gap-1">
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
                          onClick={() => beginEdit(message)}
                        >
                          <PencilIcon className="size-3.5" />
                          <span className="sr-only">{t("chat.edit")}</span>
                        </Button>
                        {message.text ? (
                          <p className="max-w-full rounded-2xl bg-secondary px-3.5 py-2.5 text-[15px] leading-6 wrap-anywhere whitespace-pre-wrap text-secondary-foreground">
                            <ChatInlineText text={message.text} />
                          </p>
                        ) : null}
                      </div>
                      {restoreByUserId.has(message.id) ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          className="gap-1 text-xs"
                          onClick={() => setRestoreTurnId(restoreByUserId.get(message.id) || null)}
                        >
                          <RotateCcwIcon className="size-3" />
                          {t("chat.restoreFiles")}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              )
            ) : (
              <AssistantMessage key={message.id} message={message} />
            ),
          )}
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
      {editingId ? null : (
        <Composer
          value={draft}
          onChange={setDraft}
          onSubmit={send}
          onStop={handleStop}
          busy={busy}
          canSend={draft.trim().length > 0 || photos.length > 0 || command !== null}
          photos={photos}
          modes={modes.map((mode) => ({ id: mode.id, label: modeLabel(mode, t) }))}
          modeId={modeId}
          configs={configs}
          models={models}
          commands={commands}
          command={command}
          values={config}
          onMode={setMode}
          onCommand={setCommand}
          onConfig={setConfig}
          onAttach={addPhotos}
          onRemove={removePhoto}
          placeholder={t("chat.placeholder")}
          label={t("chat.send")}
          icon={<ArrowUpIcon />}
        />
      )}
    </div>
  );
}
