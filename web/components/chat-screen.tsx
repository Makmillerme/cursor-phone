"use client";

import { ArrowUpIcon, FileIcon, XIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { useChatModel, type ChatMessage, type ChatMode } from "@/components/chat-model";
import { useI18n } from "@/components/i18n-provider";
import { Composer } from "@/components/composer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { openInBrowser } from "@/lib/browser-open";
import { localServerUrls } from "@/lib/local-url";

function modeLabel(mode: ChatMode, t: (key: "mode.agent" | "mode.plan" | "mode.ask" | "mode.debug" | "mode.multitask") => string) {
  if (mode.id === "plan") return t("mode.plan");
  if (mode.id === "ask") return t("mode.ask");
  if (mode.id === "debug") return t("mode.debug");
  if (mode.id === "multitask") return t("mode.multitask");
  return t("mode.agent");
}

function serverLinks(message: ChatMessage) {
  if (message.role !== "assistant") return [];
  const found = message.steps.flatMap((step) => step.urls ?? []);
  for (const url of localServerUrls(message.text)) {
    if (!found.includes(url)) found.push(url);
  }
  return found;
}

function statusLabel(
  status: string,
  t: (key: "status.completed" | "status.failed" | "status.pending" | "status.running") => string,
) {
  if (status === "completed") return t("status.completed");
  if (status === "failed") return t("status.failed");
  if (status === "pending") return t("status.pending");
  return t("status.running");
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
    addPhotos,
    removePhoto,
    send,
    hydrateActive,
  } = useChatModel();
  const { t } = useI18n();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);

  function onScroll() {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const distance = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    stickRef.current = distance < 80;
  }

  useEffect(() => {
    stickRef.current = true;
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [activeId]);

  useEffect(() => {
    if (!stickRef.current) return;
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [messages]);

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
      <div
        ref={scrollerRef}
        onScroll={onScroll}
        className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain"
      >
        <div className="flex min-w-0 flex-col gap-4 px-4 py-4">
          {messages.length === 0 ? (
            <p className="px-2 py-16 text-center font-mono text-sm text-muted-foreground">
              {t("chat.new")}
            </p>
          ) : null}
          {messages.map((message) =>
            message.role === "user" ? (
              <div key={message.id} className="flex justify-end">
                <div className="flex max-w-[85%] min-w-0 flex-col items-end gap-2">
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
                  {message.text ? (
                    <p className="max-w-full rounded-2xl bg-primary px-3 py-2 font-mono text-sm leading-6 wrap-anywhere whitespace-pre-wrap text-primary-foreground">
                      {message.text}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : (
              <div key={message.id} className="flex min-w-0 flex-col gap-2">
                {message.thought ? (
                  <details className="max-w-full font-mono text-xs leading-5 text-muted-foreground">
                    <summary>{t("chat.thought")}</summary>
                    <p className="mt-1 wrap-anywhere whitespace-pre-wrap">{message.thought}</p>
                  </details>
                ) : null}
                {message.steps.map((step) => (
                  <details key={step.id} className="max-w-full font-mono text-xs leading-5">
                    <summary className="flex min-w-0 cursor-pointer items-center gap-2">
                      {step.status === "in_progress" || step.status === "pending" ? (
                        <Spinner className="size-3 shrink-0" />
                      ) : null}
                      <span className="min-w-0 flex-1 truncate">{step.title}</span>
                      <span className="shrink-0 text-muted-foreground">{statusLabel(step.status, t)}</span>
                    </summary>
                    {step.paths.length > 0 ? (
                      <p className="mt-1 wrap-anywhere whitespace-pre-wrap text-muted-foreground">
                        {step.paths.join("\n")}
                      </p>
                    ) : null}
                  </details>
                ))}
                {message.pending && !message.text ? <Spinner /> : null}
                {message.text ? (
                  <p className="max-w-full font-mono text-sm leading-6 wrap-anywhere whitespace-pre-wrap">
                    {message.text}
                  </p>
                ) : null}
                {serverLinks(message).map((url) => (
                  <Button
                    key={url}
                    type="button"
                    variant="ghost"
                    className="h-auto justify-start border border-input bg-background px-3 py-2 font-mono text-xs dark:bg-background"
                    onClick={() => openInBrowser(url, true)}
                  >
                    <span className="truncate">{url}</span>
                  </Button>
                ))}
              </div>
            ),
          )}
        </div>
      </div>
      {queue.length > 0 ? (
        <div className="flex flex-col gap-1 border-t px-3 py-2">
          {queue.map((item) => (
            <div key={item.id} className="flex items-center gap-1">
              <p className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{item.text}</p>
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
      <Composer
        value={draft}
        onChange={setDraft}
        onSubmit={send}
        onStop={stop}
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
    </div>
  );
}
