"use client";

import { PanelLeftIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { useChatModel } from "@/components/chat-model";
import type { TranscriptMessage } from "@/lib/chat-record";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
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


function when(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("uk", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function ThreadSheet() {
  const { activeId, busyIds, openThread, createThread, removeThread } = useChatModel();
  const [open, setOpen] = useState(false);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [pending, setPending] = useState(false);
  const loadSeq = useRef(0);

  async function load() {
    const seq = ++loadSeq.current;
    const response = await fetch("/api/threads", { cache: "no-store" });
    if (!response.ok) throw new Error("Не вдалося прочитати треди");
    const body = (await response.json()) as { threads: Thread[] };
    if (seq !== loadSeq.current) return;
    setThreads(body.threads);
  }

  async function create() {
    setPending(true);
    try {
      await createThread();
      setOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Помилка треду");
    } finally {
      setPending(false);
    }
  }

  function choose(thread: Thread) {
    openThread(thread.id, thread.prompts, thread.messages ?? []);
    setOpen(false);
  }

  async function remove(thread: Thread) {
    if (!window.confirm("Видалити цей тред?")) return;
    try {
      await removeThread(thread.id);
      loadSeq.current += 1;
      setThreads((current) => current.filter((item) => item.id !== thread.id));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Не вдалося видалити");
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load().catch(() => toast.error("Не вдалося прочитати треди"));
      }}
    >
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="size-10 shrink-0 rounded-xl">
          <PanelLeftIcon />
          <span className="sr-only">Треди</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-[86%] gap-0 p-0 sm:max-w-sm">
        <SheetHeader className="border-b pr-12">
          <SheetTitle className="font-mono text-sm">Треди</SheetTitle>
          <SheetDescription>Розмови з цим агентом</SheetDescription>
        </SheetHeader>
        <div className="px-3 py-3">
          <Button className="h-10 w-full rounded-xl" onClick={() => void create()} disabled={pending}>
            <PlusIcon />
            Новий тред
          </Button>
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-1 px-2 pb-4">
            {threads.length === 0 ? (
              <p className="px-2 py-6 text-center text-sm text-muted-foreground">Поки немає тредів</p>
            ) : (
              threads.map((thread) => (
                <div key={thread.id} className="flex items-stretch gap-1">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => choose(thread)}
                    className={`flex min-w-0 flex-1 flex-col items-start gap-1 rounded-xl px-3 py-2.5 text-left ${
                      thread.id === activeId ? "bg-muted" : "hover:bg-muted/60"
                    }`}
                  >
                    <span className="line-clamp-2 font-mono text-sm leading-5">{thread.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {busyIds.includes(thread.id) ? "пише" : when(thread.updatedAt)}
                    </span>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-10 shrink-0 rounded-xl"
                    onClick={() => void remove(thread)}
                  >
                    <Trash2Icon />
                    <span className="sr-only">Видалити</span>
                  </Button>
                </div>
              ))
            )}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
