"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { AskQuestion, PlanTodo } from "@/lib/agent-session";

async function respond(kind: string, requestId: number, outcome: unknown) {
  await fetch("/api/chat/client", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, requestId, outcome }),
  });
}

export function AskPrompt({
  open,
  requestId,
  title,
  questions,
  onDone,
}: {
  open: boolean;
  requestId: number;
  title?: string;
  questions: AskQuestion[];
  onDone: () => void;
}) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<Record<string, string[]>>({});

  function toggle(question: AskQuestion, optionId: string) {
    setSelected((current) => {
      const prev = current[question.id] ?? [];
      if (question.allowMultiple) {
        const next = prev.includes(optionId) ? prev.filter((id) => id !== optionId) : [...prev, optionId];
        return { ...current, [question.id]: next };
      }
      return { ...current, [question.id]: [optionId] };
    });
  }

  async function submit() {
    const answers = questions.map((question) => ({
      questionId: question.id,
      selectedOptionIds: selected[question.id] ?? [],
    }));
    await respond("ask", requestId, { outcome: "answered", answers });
    onDone();
  }

  async function skip() {
    await respond("ask", requestId, { outcome: "skipped" });
    onDone();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) void skip(); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title || t("acp.askTitle")}</DialogTitle>
          <DialogDescription>{t("acp.askHint")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {questions.map((question) => (
            <div key={question.id} className="flex flex-col gap-2">
              <p className="text-sm font-medium">{question.prompt}</p>
              <div className="flex flex-col gap-1">
                {question.options.map((option) => {
                  const active = (selected[question.id] ?? []).includes(option.id);
                  return (
                    <Button
                      key={option.id}
                      type="button"
                      variant={active ? "secondary" : "outline"}
                      className="h-auto justify-start whitespace-normal px-3 py-2 text-left text-sm"
                      onClick={() => toggle(question, option.id)}
                    >
                      {option.label}
                    </Button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="ghost" onClick={() => void skip()}>
            {t("acp.skip")}
          </Button>
          <Button type="button" onClick={() => void submit()}>
            {t("acp.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PlanPrompt({
  open,
  requestId,
  name,
  overview,
  plan,
  todos,
  onDone,
}: {
  open: boolean;
  requestId: number;
  name?: string;
  overview?: string;
  plan: string;
  todos: PlanTodo[];
  onDone: () => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const doneRef = useRef(false);

  async function finish(decision: "accepted" | "rejected") {
    if (doneRef.current || busy) return;
    doneRef.current = true;
    setBusy(true);
    try {
      const response = await fetch("/api/chat/client", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "plan",
          requestId,
          outcome: { outcome: decision },
          name,
          overview,
          plan,
          todos,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error || t("acp.planFail"));
      onDone();
    } catch (error) {
      doneRef.current = false;
      toast.error(error instanceof Error ? error.message : t("acp.planFail"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) void finish("rejected");
      }}
    >
      <SheetContent
        side="bottom"
        className="flex h-[85dvh] max-h-[85dvh] flex-col gap-3 overflow-hidden p-4"
      >
        <SheetHeader className="shrink-0">
          <SheetTitle>{name || t("acp.planTitle")}</SheetTitle>
          {overview ? <SheetDescription>{overview}</SheetDescription> : null}
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border p-3">
          <pre className="whitespace-pre-wrap font-sans text-sm leading-6">{plan}</pre>
          {todos.length > 0 ? (
            <ul className="mt-3 flex flex-col gap-1 text-xs text-muted-foreground">
              {todos.map((todo) => (
                <li key={todo.id}>
                  [{todo.status}] {todo.content}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <SheetFooter className="shrink-0 flex-row gap-2">
          <Button
            type="button"
            variant="ghost"
            className="flex-1"
            disabled={busy}
            onClick={() => void finish("rejected")}
          >
            {t("acp.reject")}
          </Button>
          <Button
            type="button"
            className="flex-1"
            disabled={busy}
            onClick={() => void finish("accepted")}
          >
            {t("acp.accept")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export function PermissionChip({
  requestId,
  title,
  options,
  onDone,
}: {
  requestId: number;
  title?: string;
  options: { optionId: string; name?: string; kind?: string }[];
  onDone: () => void;
}) {
  const { t } = useI18n();

  async function choose(optionId: string) {
    await respond("permission", requestId, { outcome: "selected", optionId });
    onDone();
  }

  return (
    <div className="mx-3 mb-2 flex flex-col gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2">
      <p className="text-xs text-muted-foreground">{title || t("acp.permissionTitle")}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Button
            key={option.optionId}
            type="button"
            size="sm"
            variant={option.kind?.includes("reject") ? "ghost" : "secondary"}
            onClick={() => void choose(option.optionId)}
          >
            {option.name || option.optionId}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function TodosPanel({ todos }: { todos: PlanTodo[] }) {
  if (todos.length === 0) return null;
  return (
    <div className="border-b border-border px-3 py-2">
      <ul className="flex flex-col gap-1">
        {todos.map((todo) => (
          <li key={todo.id} className="flex items-start gap-2 text-xs">
            <span className="mt-0.5 shrink-0 text-muted-foreground">{todo.status}</span>
            <span className="min-w-0 flex-1">{todo.content}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
