"use client";

import { CheckIcon, ChevronRightIcon, LoaderCircleIcon, WrenchIcon } from "lucide-react";
import { memo, useMemo, useState, type ReactNode } from "react";

import type { ChatMessage, ChatStep } from "@/components/chat-model";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ImagePreviewDialog } from "@/components/image-preview-dialog";
import { Spinner } from "@/components/ui/spinner";
import { looksLikeSummarization, partsFromLegacy } from "@/lib/assistant-parts";
import { ChatRichText } from "@/lib/chat-rich-text";
import type { MessageKey } from "@/lib/i18n";

type Assistant = Extract<ChatMessage, { role: "assistant" }>;

function formatDuration(ms: number, t: (key: MessageKey, vars?: Record<string, string | number>) => string) {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  if (totalSec < 60) return t("chat.durationSec", { n: totalSec });
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return t("chat.durationMinSec", { m: minutes, s: seconds });
}

function formatClock(at: number, locale: string) {
  try {
    return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(at));
  } catch {
    const date = new Date(at);
    const hh = String(date.getHours()).padStart(2, "0");
    const mm = String(date.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }
}

function allSteps(message: Assistant): ChatStep[] {
  if (message.parts?.length) {
    return message.parts.flatMap((part) => (part.kind === "tools" ? part.steps : []));
  }
  return message.steps;
}

function imageSteps(message: Assistant) {
  return allSteps(message).filter((step) => step.kind === "image" && (step.urls?.[0] || step.paths[0]));
}

function isShellishStep(step: ChatStep) {
  const kind = (step.kind || "").toLowerCase();
  const title = step.title || "";
  const titleLower = title.toLowerCase();
  return (
    /^(execute|shell|bash|command|terminal|powershell|pwsh|run_terminal_cmd|run_command|run-terminal-cmd)$/i.test(
      kind,
    ) ||
    /^Execute/i.test(title) ||
    /^Shell/i.test(title) ||
    /execute_shell_command/i.test(title) ||
    /run_terminal_cmd/i.test(title) ||
    /run_command/i.test(title) ||
    /serena.*shell/i.test(titleLower) ||
    /agent shell/i.test(titleLower) ||
    // Cursor/ACP often titles shell tools as "Shell: …" or bare command lines with shell kind missing.
    (/^\$\s/m.test(title) && /shell|bash|terminal|execute/i.test(kind + title))
  );
}

function isRealFileDiff(diff: string) {
  return /^diff --git /m.test(diff) || (/^@@[- ]/m.test(diff) && /^\+\+\+ /m.test(diff));
}

function diffSteps(message: Assistant) {
  // File edits only — never promote shell/Execute stdout into always-open bottom cards.
  return allSteps(message).filter(
    (step) => Boolean(step.diff) && !isShellishStep(step) && isRealFileDiff(step.diff || ""),
  );
}

function stepRunning(step: ChatStep) {
  return step.status === "in_progress" || step.status === "pending" || step.status === "running";
}

function stepLabel(step: ChatStep) {
  const title = step.title.trim() || step.kind || "tool";
  const match = title.match(/^([\w.-]+)\s*:\s*(.+)$/);
  if (!match) return { server: "", name: title };
  return { server: match[1], name: match[2] };
}

function ToolRow({ step }: { step: ChatStep }) {
  const { t } = useI18n();
  const label = stepLabel(step);
  const running = stepRunning(step);
  const failed = step.status === "failed";
  return (
    <div className="flex min-w-0 items-start gap-2 rounded-lg px-1 py-1.5">
      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center text-muted-foreground">
        {running ? (
          <LoaderCircleIcon className="size-3.5 animate-spin" />
        ) : failed ? (
          <span className="text-[10px] text-destructive">!</span>
        ) : (
          <CheckIcon className="size-3.5" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] leading-5 text-foreground/90">
          {label.server ? (
            <>
              <span className="text-muted-foreground">{label.server}</span>
              <span className="text-muted-foreground"> · </span>
              <span>{label.name}</span>
            </>
          ) : (
            label.name
          )}
        </p>
        {step.paths.length > 0 ? (
          <p className="mt-0.5 wrap-anywhere font-mono text-[11px] leading-4 text-muted-foreground">
            {step.paths.slice(0, 3).join(" · ")}
            {step.paths.length > 3 ? ` +${step.paths.length - 3}` : ""}
          </p>
        ) : null}
      </div>
      <span className="shrink-0 pt-0.5 text-[11px] text-muted-foreground">
        {running ? t("status.running") : failed ? t("status.failed") : t("status.completed")}
      </span>
    </div>
  );
}

function DiffBlock({ step }: { step: ChatStep }) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="min-w-0 overflow-hidden rounded-xl border">
      <div className="flex items-center gap-1 border-b px-2 py-1.5">
        <CollapsibleTrigger asChild>
          <Button type="button" variant="ghost" className="h-8 min-w-0 flex-1 justify-start gap-2 px-1">
            <ChevronRightIcon className={`size-3.5 shrink-0 transition-transform ${open ? "rotate-90" : ""}`} />
            <span className="min-w-0 flex-1 truncate text-left text-xs">{step.title || "diff"}</span>
          </Button>
        </CollapsibleTrigger>
        {step.paths[0] ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 shrink-0 text-xs"
            onClick={() => {
              window.dispatchEvent(new CustomEvent("cursor-mobile-open-file", { detail: { path: step.paths[0] } }));
            }}
          >
            Code
          </Button>
        ) : null}
      </div>
      <CollapsibleContent>
        <pre className="max-h-64 overflow-auto bg-muted/30 p-3 font-mono text-[11px] leading-4 whitespace-pre-wrap">
          {step.diff}
        </pre>
      </CollapsibleContent>
    </Collapsible>
  );
}

function ToolsBlock({ steps }: { steps: ChatStep[] }) {
  const { t } = useI18n();
  const running = steps.some(stepRunning);
  const [open, setOpen] = useState(false);
  const count = steps.filter((step) => step.kind !== "image").length;
  const visible = steps.filter((step) => step.kind !== "image");

  if (count === 0) return null;

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="min-w-0">
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="h-8 w-full justify-start gap-2 rounded-lg px-2 text-muted-foreground hover:text-foreground"
        >
          {running ? (
            <LoaderCircleIcon className="size-3.5 animate-spin" />
          ) : (
            <WrenchIcon className="size-3.5" />
          )}
          <span className="min-w-0 flex-1 truncate text-left text-[13px] font-medium">
            {running ? t("chat.exploring", { count }) : t("chat.explored", { count })}
          </span>
          <ChevronRightIcon className={`size-3.5 transition-transform ${open ? "rotate-90" : ""}`} />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="border-l border-border/70 ml-3 pl-2">
        <div className="flex flex-col py-1">
          {visible.map((step) => (
            <ToolRow key={step.id} step={step} />
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function ShellCommandBlock({ step }: { step: ChatStep }) {
  const { t } = useI18n();
  const running = stepRunning(step);
  const [open, setOpen] = useState(false);
  const label = stepLabel(step);
  const body = (step.diff || "").trim();

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="min-w-0">
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="h-8 w-full justify-start gap-2 rounded-lg px-2 text-muted-foreground hover:text-foreground"
        >
          {running ? <LoaderCircleIcon className="size-3.5 animate-spin" /> : null}
          <span className="min-w-0 flex-1 truncate text-left text-[13px] font-medium">
            {running ? t("chat.commandRunning") : t("chat.commandRun")}
          </span>
          <ChevronRightIcon className={`size-3.5 transition-transform ${open ? "rotate-90" : ""}`} />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="flex flex-col gap-1 px-2 pb-2">
          <p className="truncate text-[12.5px] leading-5 text-foreground/90">
            {label.server ? (
              <>
                <span className="text-muted-foreground">{label.server}</span>
                <span className="text-muted-foreground"> · </span>
                <span>{label.name}</span>
              </>
            ) : (
              label.name
            )}
          </p>
          {body ? (
            <pre className="max-h-48 overflow-auto rounded-lg bg-muted/30 p-2 font-mono text-[11px] leading-4 whitespace-pre-wrap text-muted-foreground">
              {body}
            </pre>
          ) : null}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function ThoughtBlock({ thought, pending }: { thought: string; pending?: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (!thought && !pending) return null;

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="min-w-0">
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="h-8 w-full justify-start gap-2 rounded-lg px-2 text-muted-foreground hover:text-foreground"
        >
          {pending && !thought ? <Spinner className="size-3.5" /> : null}
          <span className="text-[13px] font-medium">
            {pending && !open ? t("chat.thinking") : t("chat.thought")}
          </span>
          <ChevronRightIcon className={`size-3.5 transition-transform ${open ? "rotate-90" : ""}`} />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        {thought ? (
          <p className="px-2 pb-2 text-[12.5px] leading-5 wrap-anywhere whitespace-pre-wrap text-muted-foreground">
            {thought}
          </p>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
}

function NoticeBlock({ text, tone }: { text: string; tone?: "summary" }) {
  const { t } = useI18n();
  const isSummary = tone === "summary" || looksLikeSummarization(text) || text === "summarizing" || text === "summarized";
  const done = text === "summarized" || (/summarized|стиснуто/i.test(text) && text !== "summarizing");
  const label = !isSummary ? text : done ? t("acp.summarized") : t("acp.summarizing");
  return (
    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12.5px] text-amber-100">
      {label}
    </div>
  );
}

function coalesceParts(parts: NonNullable<Assistant["parts"]>) {
  const out: NonNullable<Assistant["parts"]> = [];
  let answerStarted = false;

  const mergeTools = (
    target: Extract<NonNullable<Assistant["parts"]>[number], { kind: "tools" }>,
    steps: Extract<NonNullable<Assistant["parts"]>[number], { kind: "tools" }> ["steps"],
  ) => {
    const seen = new Set(target.steps.map((step) => step.id));
    const merged = [...target.steps];
    for (const step of steps) {
      if (seen.has(step.id)) {
        const index = merged.findIndex((item) => item.id === step.id);
        if (index >= 0) merged[index] = step;
      } else {
        seen.add(step.id);
        merged.push(step);
      }
    }
    return { ...target, steps: merged };
  };

  for (const part of parts) {
    if (part.kind === "text") answerStarted = true;

    if (!answerStarted && part.kind === "thought") {
      const index = out.findIndex((item) => item.kind === "thought");
      if (index >= 0 && out[index]?.kind === "thought") {
        const current = out[index];
        out[index] = {
          ...current,
          text: `${current.text}

${part.text}`.slice(-12000),
        };
        continue;
      }
    }

    if (!answerStarted && part.kind === "tools") {
      const index = out.findIndex((item) => item.kind === "tools");
      if (index >= 0 && out[index]?.kind === "tools") {
        out[index] = mergeTools(out[index], part.steps);
        continue;
      }
    }

    const last = out[out.length - 1];
    if (part.kind === "thought" && last?.kind === "thought") {
      out[out.length - 1] = { ...last, text: `${last.text}

${part.text}`.slice(-12000) };
      continue;
    }
    if (part.kind === "tools" && last?.kind === "tools") {
      out[out.length - 1] = mergeTools(last, part.steps);
      continue;
    }
    if (part.kind === "text" && last?.kind === "text") {
      out[out.length - 1] = { ...last, text: last.text + part.text };
      continue;
    }
    out.push(part);
  }
  return out;
}

function renderParts(message: Assistant) {
  const raw =
    message.parts && message.parts.length > 0
      ? message.parts
      : partsFromLegacy({
          text: message.text,
          thought: message.thought,
          steps: message.steps,
        });
  const parts = coalesceParts(raw);
  const nodes: ReactNode[] = [];
  if (message.pending && parts.length === 0) {
    nodes.push(<ThoughtBlock key="pending-thought" thought="" pending />);
  }
  for (const part of parts) {
    if (part.kind === "thought") {
      nodes.push(
        <ThoughtBlock
          key={part.id}
          thought={part.text}
          pending={message.pending && !part.text}
        />,
      );
    } else if (part.kind === "tools") {
      // Keep ShellCommandBlock interleaved with ToolsBlock in step arrival order.
      let otherRun: typeof part.steps = [];
      let runIndex = 0;
      const flushOther = () => {
        if (otherRun.length === 0) return;
        const steps = otherRun;
        otherRun = [];
        nodes.push(
          <ToolsBlock key={`${part.id}-tools-${runIndex++}-${steps[0]?.id ?? "x"}`} steps={steps} />,
        );
      };
      for (const step of part.steps) {
        if (isShellishStep(step)) {
          flushOther();
          nodes.push(<ShellCommandBlock key={`${part.id}-shell-${step.id}`} step={step} />);
        } else {
          otherRun.push(step);
        }
      }
      flushOther();
    } else if (part.kind === "notice") {
      nodes.push(<NoticeBlock key={part.id} text={part.text} tone={part.tone} />);
    } else if (part.kind === "text" && part.text) {
      nodes.push(<ChatRichText key={part.id} text={part.text} />);
    }
  }
  return nodes;
}

export const AssistantMessage = memo(function AssistantMessage({ message }: { message: Assistant }) {
  const { t, locale } = useI18n();
  const images = useMemo(() => imageSteps(message), [message]);
  const diffs = useMemo(() => diffSteps(message), [message]);
  const [previewImage, setPreviewImage] = useState<{ src: string; title?: string } | null>(null);
  const replyMeta =
    !message.pending &&
    typeof message.startedAt === "number" &&
    typeof message.endedAt === "number" &&
    message.endedAt >= message.startedAt
      ? t("chat.replyMeta", {
          duration: formatDuration(message.endedAt - message.startedAt, t),
          time: formatClock(message.endedAt, locale),
        })
      : null;

  return (
    <div data-chat-msg className="flex min-w-0 flex-col gap-2">
      {renderParts(message)}
      {images.map((step) => {
        const src = step.urls?.[0];
        if (!src) return null;
        return (
          <figure key={step.id} className="overflow-hidden rounded-xl border">
            <button
              type="button"
              className="block w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => setPreviewImage({ src, title: step.title || undefined })}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={step.title} className="max-h-80 w-full object-contain bg-muted/30" />
            </button>
            {step.title ? <figcaption className="px-3 py-2 text-xs text-muted-foreground">{step.title}</figcaption> : null}
          </figure>
        );
      })}
      {diffs.map((step) => (
        <DiffBlock key={`diff-${step.id}`} step={step} />
      ))}
      {replyMeta ? <p className="text-[11px] leading-4 text-muted-foreground">{replyMeta}</p> : null}
      <ImagePreviewDialog
        src={previewImage?.src ?? null}
        title={previewImage?.title ?? null}
        open={Boolean(previewImage)}
        onOpenChange={(next) => {
          if (!next) setPreviewImage(null);
        }}
      />
    </div>
  );
});
