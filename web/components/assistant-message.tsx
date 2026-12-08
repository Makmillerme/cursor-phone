"use client";

import { CheckIcon, ChevronRightIcon, LoaderCircleIcon, WrenchIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import type { ChatMessage, ChatStep } from "@/components/chat-model";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Spinner } from "@/components/ui/spinner";
import type { AssistantPart } from "@/lib/assistant-parts";
import { partsFromLegacy } from "@/lib/assistant-parts";
import { ChatLinkPill, ChatRichText } from "@/lib/chat-rich-text";
import { localServerUrls } from "@/lib/local-url";

type Assistant = Extract<ChatMessage, { role: "assistant" }>;

function allSteps(message: Assistant): ChatStep[] {
  if (message.parts?.length) {
    return message.parts.flatMap((part) => (part.kind === "tools" ? part.steps : []));
  }
  return message.steps;
}

function messageText(message: Assistant) {
  if (message.parts?.length) {
    return message.parts
      .filter((part): part is Extract<AssistantPart, { kind: "text" }> => part.kind === "text")
      .map((part) => part.text)
      .join("");
  }
  return message.text;
}

function serverLinks(message: Assistant) {
  const text = messageText(message);
  const found = allSteps(message)
    .filter((step) => step.kind !== "image")
    .flatMap((step: ChatStep) => step.urls ?? [])
    .filter((url) => !url.startsWith("data:") && !text.includes(url));
  for (const url of localServerUrls(text)) {
    // already rendered inline from message text
    if (text.includes(url) || text.includes(url.replace(/^https?:\/\//i, ""))) continue;
    if (!found.includes(url)) found.push(url);
  }
  return found;
}

function imageSteps(message: Assistant) {
  return allSteps(message).filter((step) => step.kind === "image" && (step.urls?.[0] || step.paths[0]));
}

function diffSteps(message: Assistant) {
  return allSteps(message).filter((step) => Boolean(step.diff));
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

function renderParts(message: Assistant) {
  const parts =
    message.parts && message.parts.length > 0
      ? message.parts
      : partsFromLegacy({
          text: message.text,
          thought: message.thought,
          steps: message.steps,
        });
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
      nodes.push(<ToolsBlock key={part.id} steps={part.steps} />);
    } else if (part.kind === "text" && part.text) {
      nodes.push(<ChatRichText key={part.id} text={part.text} />);
    }
  }
  if (message.pending && parts.every((part) => part.kind !== "thought") && parts.length > 0) {
    // keep spinner only when still waiting before first thought/text — already handled above
  }
  return nodes;
}

export function AssistantMessage({ message }: { message: Assistant }) {
  const links = useMemo(() => serverLinks(message), [message]);
  const images = useMemo(() => imageSteps(message), [message]);
  const diffs = useMemo(() => diffSteps(message), [message]);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {renderParts(message)}
      {images.map((step) => {
        const src = step.urls?.[0];
        if (!src) return null;
        return (
          <figure key={step.id} className="overflow-hidden rounded-xl border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={step.title} className="max-h-80 w-full object-contain bg-muted/30" />
            {step.title ? <figcaption className="px-3 py-2 text-xs text-muted-foreground">{step.title}</figcaption> : null}
          </figure>
        );
      })}
      {diffs.map((step) => (
        <div key={`diff-${step.id}`} className="overflow-hidden rounded-xl border">
          <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
            <p className="truncate text-xs">{step.title || "diff"}</p>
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
          <pre className="max-h-64 overflow-auto bg-muted/30 p-3 font-mono text-[11px] leading-4 whitespace-pre-wrap">
            {step.diff}
          </pre>
        </div>
      ))}
      {links.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {links.map((url) => (
            <ChatLinkPill key={url} url={url} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
