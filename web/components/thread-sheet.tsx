"use client";

import { PanelLeftIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useChatModel } from "@/components/chat-model";
import { useI18n } from "@/components/i18n-provider";
import { SettingsSheet } from "@/components/settings-sheet";
import type { TranscriptMessage } from "@/lib/chat-record";
import { forgetThread, loadThreads, peekThreads, prefetchSheets, restoreThread, subscribeThreads, type CachedThread } from "@/lib/sheet-data";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import { CursorWordmark } from "@/components/cursor-mark";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

export type Thread = {
  id: string;
  title: string;
  updatedAt: string;
  prompts: string[];
  messages?: TranscriptMessage[];
};

function when(value: string, locale: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatTokens(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(value);
}

function estimateUsedTokens(messages: { role: string; text?: string }[]) {
  let chars = 0;
  for (const message of messages) {
    if (typeof message.text === "string") chars += message.text.length;
  }
  return Math.max(0, Math.ceil(chars / 4));
}

function ContextTokenBadge() {
  const { t } = useI18n();
  const { messages, models, config } = useChatModel();
  const modelId = config.model || models[0]?.id || "";
  const selected = models.find((model) => model.id === modelId)?.context ?? null;
  const fromCatalog = models.find((model) => typeof model.context === "number" && model.context > 0)?.context ?? null;
  const max = selected && selected > 0 ? selected : fromCatalog && fromCatalog > 0 ? fromCatalog : 200_000;
  const used = Math.min(max, estimateUsedTokens(messages));
  return (
    <span className="ml-auto rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] font-normal tabular-nums text-muted-foreground">
      {t("threads.contextTokens")
        .replace("{used}", formatTokens(used))
        .replace("{max}", formatTokens(max))}
    </span>
  );
}

export function ThreadSheet({ onLoggedOut }: { onLoggedOut?: () => void }) {
  const { t, locale } = useI18n();
  const { activeId, busyIds, openThread, createThread, removeThread, models } = useChatModel();
  const [open, setOpen] = useState(false);
  const [threads, setThreads] = useState<CachedThread[]>(() => peekThreads());
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(!peekThreads().length);
  const [deleteTarget, setDeleteTarget] = useState<CachedThread | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => subscribeThreads(setThreads), []);

  useEffect(() => {
    const empty = peekThreads().length === 0;
    if (empty) setLoading(true);
    void loadThreads()
      .catch(() => {
        if (empty) toast.error(t("threads.errorLoad"));
      })
      .finally(() => setLoading(false));
  }, [t]);

  async function create() {
    setPending(true);
    try {
      await createThread();
      setOpen(false);
      void loadThreads(true).catch(() => undefined);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("threads.errorCreate"));
    } finally {
      setPending(false);
    }
  }

  async function choose(thread: CachedThread) {
    setPending(true);
    try {
      const response = await fetch(`/api/threads?id=${encodeURIComponent(thread.id)}`, {
        cache: "no-store",
      });
      const body = (await response.json()) as { thread?: Thread; error?: string };
      if (!response.ok || !body.thread) {
        throw new Error(body.error || t("threads.errorLoad"));
      }
      const full = body.thread;
      openThread(full.id, full.prompts, (full.messages as TranscriptMessage[] | undefined) ?? []);
      setOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("threads.errorLoad"));
    } finally {
      setPending(false);
    }
  }

  async function confirmDelete() {
    const thread = deleteTarget;
    if (!thread) return;
    setDeleting(true);
    const wasActive = thread.id === activeId;
    forgetThread(thread.id);
    try {
      await removeThread(thread.id);
      void loadThreads(true).catch(() => undefined);
      if (wasActive) setOpen(false);
      setDeleteTarget(null);
    } catch (error) {
      restoreThread(thread.id);
      void loadThreads(true).catch(() => undefined);
      toast.error(error instanceof Error ? error.message : t("threads.errorDelete"));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) return;
        void prefetchSheets();
        if (peekThreads().length === 0) setLoading(true);
        void loadThreads()
          .catch(() => {
            if (peekThreads().length === 0) toast.error(t("threads.errorLoad"));
          })
          .finally(() => setLoading(false));
      }}
    >
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="size-10 shrink-0 rounded-xl">
          <PanelLeftIcon />
          <span className="sr-only">{t("nav.threads")}</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="flex w-[86%] flex-col gap-0 p-0 sm:max-w-sm">
        <SheetHeader className="border-b pr-12">
          <SheetTitle className="flex w-full items-center gap-2 text-base font-semibold tracking-tight">
            <CursorWordmark markClassName="size-5 shrink-0" />
            <ContextTokenBadge />
          </SheetTitle>
          <SheetDescription className="sr-only">{t("nav.threads")}</SheetDescription>
        </SheetHeader>
        <div className="px-3 py-3">
          <Button className="h-10 w-full rounded-xl" onClick={() => void create()} disabled={pending}>
            <PlusIcon />
            {t("threads.new")}
          </Button>
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-1 px-2 pb-4">
            {loading && threads.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-2 py-10 text-muted-foreground">
                <Spinner />
                <p className="text-sm">{t("threads.loading")}</p>
              </div>
            ) : threads.length === 0 ? (
              <p className="px-2 py-6 text-center text-sm text-muted-foreground">{t("threads.empty")}</p>
            ) : (
              threads.map((thread) => (
                <div key={thread.id} className="flex items-stretch gap-1">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => void choose(thread)}
                    className={`flex min-w-0 flex-1 flex-col items-start gap-1 rounded-xl px-3 py-2.5 text-left ${
                      thread.id === activeId ? "bg-muted" : "hover:bg-muted/60"
                    }`}
                  >
                    <span className="line-clamp-2 text-sm leading-5">
                      {thread.title === "Новий тред" || thread.title === "New thread"
                        ? t("threads.new")
                        : thread.title}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {busyIds.includes(thread.id) ? t("status.writing") : when(thread.updatedAt, locale)}
                    </span>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-10 shrink-0 rounded-xl"
                    onClick={() => setDeleteTarget(thread)}
                  >
                    <Trash2Icon />
                    <span className="sr-only">{t("threads.delete")}</span>
                  </Button>
                </div>
              ))
            )}
          </div>
        </ScrollArea>
        <div className="border-t px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <SettingsSheet
            models={models.map((model) => ({ id: model.id, name: model.name }))}
            onLoggedOut={() => {
              setOpen(false);
              onLoggedOut?.();
            }}
          />
        </div>
      </SheetContent>
    </Sheet>
    <Dialog
      open={Boolean(deleteTarget)}
      onOpenChange={(next) => {
        if (!next && !deleting) setDeleteTarget(null);
      }}
    >
      <DialogContent showCloseButton={false} className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("threads.deleteTitle")}</DialogTitle>
          <DialogDescription>{t("threads.deleteConfirm")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            disabled={deleting}
            onClick={() => setDeleteTarget(null)}
          >
            {t("threads.deleteCancel")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={deleting}
            onClick={() => void confirmDelete()}
          >
            {deleting ? <Spinner className="size-4" /> : null}
            {t("threads.delete")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
