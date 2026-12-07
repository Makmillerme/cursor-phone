"use client";

import { ArrowUpIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { useChatModel, type ChatMessage, type ChatMode } from "@/components/chat-model";
import { Composer } from "@/components/composer";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { openInBrowser } from "@/lib/browser-open";
import { localServerUrls } from "@/lib/local-url";

const MODE_LABEL: Record<string, string> = {
  default: "Агент",
  agent: "Агент",
  plan: "План",
  ask: "Запитання",
  debug: "Дебаг",
};

function modeLabel(mode: ChatMode) {
  return MODE_LABEL[mode.id] ?? mode.name;
}

function serverLinks(message: ChatMessage) {
  if (message.role !== "assistant") return [];
  const found = message.steps.flatMap((step) => step.urls ?? []);
  for (const url of localServerUrls(message.text)) {
    if (!found.includes(url)) found.push(url);
  }
  return found;
}

function statusLabel(status: string) {
  if (status === "completed") return "готово";
  if (status === "failed") return "помилка";
  if (status === "pending") return "очікує";
  return "триває";
}

export function ChatScreen() {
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
    setDraft,
    setMode,
    setCommand,
    setConfig,
    addPhotos,
    removePhoto,
    send,
  } = useChatModel();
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
    window.visualViewport?.addEventListener("resize", stick);
    return () => window.visualViewport?.removeEventListener("resize", stick);
  }, []);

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
              Нова розмова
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
                    <summary>Думка</summary>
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
                      <span className="shrink-0 text-muted-foreground">{statusLabel(step.status)}</span>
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
      <Composer
        value={draft}
        onChange={setDraft}
        onSubmit={send}
        busy={busy}
        canSend={draft.trim().length > 0 || photos.length > 0 || command !== null}
        photos={photos}
        modes={modes.map((mode) => ({ id: mode.id, label: modeLabel(mode) }))}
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
        placeholder="Повідомлення"
        label="Надіслати"
        icon={<ArrowUpIcon />}
      />
    </div>
  );
}
