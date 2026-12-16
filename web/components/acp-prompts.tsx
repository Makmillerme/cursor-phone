"use client";

import { useEffect, useRef, useState } from "react";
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
  relativePath,
  built = false,
  onDone,
  onBuild,
}: {
  open: boolean;
  requestId: number;
  name?: string;
  overview?: string;
  plan: string;
  todos: PlanTodo[];
  relativePath?: string | null;
  /** After Build started: keep View, hide Build. */
  built?: boolean;
  onDone: () => void;
  onBuild?: () => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [path, setPath] = useState<string | null>(relativePath ?? null);
  const acceptedRef = useRef(requestId <= 0);
  useEffect(() => {
    if (relativePath) setPath(relativePath);
  }, [relativePath]);
  useEffect(() => {
    acceptedRef.current = requestId <= 0;
  }, [requestId]);
  // Prefer overview blurb; fall back to plan body. Avoid starting mid-word in the card.
  const previewSource = (overview?.trim() || plan.trim());
  const preview = previewSource.slice(0, 480);
  const truncated = previewSource.length > preview.length;

  async function ensureSaved() {
    if (path) return path;
    const response = await fetch("/api/chat/client", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "plan-preview",
        requestId,
        name,
        overview,
        plan,
        todos,
      }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      relative?: string;
      error?: string;
    };
    if (!response.ok || !body.relative) {
      throw new Error(body.error || t("acp.planFail"));
    }
    setPath(body.relative);
    return body.relative;
  }

  async function acceptIfNeeded() {
    if (acceptedRef.current || requestId <= 0) {
      acceptedRef.current = true;
      return path ?? (await ensureSaved());
    }
    const relative = await ensureSaved();
    const response = await fetch("/api/chat/client", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "plan",
        requestId,
        outcome: { outcome: "accepted" },
        name,
        overview,
        plan,
        todos,
      }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
      relative?: string;
    };
    if (!response.ok) throw new Error(body.error || t("acp.planFail"));
    acceptedRef.current = true;
    if (body.relative) setPath(body.relative);
    return body.relative ?? relative;
  }

  async function viewPlan() {
    if (busy) return;
    setBusy(true);
    try {
      const openPath = path || (await ensureSaved());
      // Accept ACP in the background so the turn is not stuck; chat stays usable.
      if (requestId > 0 && !acceptedRef.current) {
        void acceptIfNeeded().catch(() => undefined);
      }
      window.dispatchEvent(
        new CustomEvent("cursor-mobile-open-file", {
          detail: { path: openPath, reveal: true },
        }),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("acp.planFail"));
    } finally {
      setBusy(false);
    }
  }

  async function build() {
    if (busy) return;
    setBusy(true);
    try {
      const openPath = await acceptIfNeeded();
      onBuild?.();
      // Keep preview in chronology; parent marks built and hides Build.
      if (openPath) {
        window.dispatchEvent(
          new CustomEvent("cursor-mobile-open-file", {
            detail: { path: openPath, reveal: false },
          }),
        );
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("acp.planFail"));
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div className="mb-1 flex min-w-0 flex-col gap-3 overflow-hidden rounded-2xl border border-border/80 bg-muted/25 p-3">
      <p className="min-w-0 text-sm font-semibold text-foreground">{name || t("acp.planTitle")}</p>
      <pre className="max-h-36 min-w-0 overflow-x-hidden overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-border/60 bg-background/60 p-3 font-sans text-[13px] leading-5 text-foreground/90 [overflow-wrap:anywhere]">
        {preview || t("acp.planTitle")}
        {truncated ? "…" : ""}
      </pre>
      {todos.length > 0 ? (
        <ul className="flex min-w-0 flex-col gap-1 text-[11px] text-muted-foreground">
          {todos.slice(0, 4).map((todo) => (
            <li key={todo.id} className="min-w-0 wrap-anywhere">
              [{todo.status}] {todo.content}
            </li>
          ))}
          {todos.length > 4 ? <li>+{todos.length - 4}</li> : null}
        </ul>
      ) : null}
      <div className="flex items-center justify-between gap-3 pt-0.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => void viewPlan()}
          className="text-sm font-medium text-white/90 underline-offset-2 hover:underline disabled:opacity-50"
        >
          {t("acp.viewPlan")}
        </button>
        {!built ? (
          <Button
            type="button"
            size="sm"
            tabIndex={-1}
            disabled={busy}
            onPointerDown={(event) => {
              // Do not steal composer focus / dismiss keyboard while a turn is streaming.
              event.preventDefault();
            }}
            onClick={() => void build()}
            className="h-8 rounded-full border border-amber-400/80 bg-amber-600 px-4 text-amber-50 hover:bg-amber-500"
          >
            {t("acp.build")}
          </Button>
        ) : null}
      </div>
    </div>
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
