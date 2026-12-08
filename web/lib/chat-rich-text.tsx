"use client";

import type { ReactNode } from "react";

import { openInBrowser } from "@/lib/browser-open";
import { peekDir } from "@/lib/sheet-data";

const INLINE_PATTERN =
  /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\((?:https?:\/\/[^)\s]+|[^)\s]+)\)|https?:\/\/[^\s<]+|(?:localhost|127\.0\.0\.1)(?::\d{2,5})?(?:\/[^\s<]*)?|\/[A-Za-z0-9_.:-]+(?![\w./\\:-]))/g;

function isSlashCommand(value: string) {
  return /^\/[A-Za-z0-9_.:-]+$/.test(value.trim());
}

function isUrlLike(value: string) {
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed)) return true;
  return /^(localhost|127\.0\.0\.1)(:\d{2,5})?(\/.*)?$/i.test(trimmed);
}

function isPathLike(value: string) {
  const trimmed = value.trim();
  if (!trimmed || isUrlLike(trimmed) || isSlashCommand(trimmed)) return false;
  if (/^file:/i.test(trimmed)) return true;
  if (/^[A-Za-z]:[\\\/]/.test(trimmed)) return true;
  if (trimmed.startsWith("\\\\")) return true;
  if (/[\\\/]/.test(trimmed) && /\.\w{1,12}$/.test(trimmed)) return true;
  if (/^[\w.-]+(?:\/[\w.-]+)+\.\w{1,12}$/.test(trimmed)) return true;
  return false;
}

function normalizeUrl(value: string) {
  const trimmed = value.trim().replace(/[),.;]+$/g, "");
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

function urlLabel(url: string) {
  try {
    const parsed = new URL(normalizeUrl(url));
    const path = parsed.pathname === "/" ? "" : parsed.pathname;
    return shortenPath(`${parsed.host}${path}${parsed.search}`);
  } catch {
    return shortenPath(url);
  }
}

function shortenPath(value: string) {
  const raw = value.trim();
  if (raw.length <= 36) return raw;
  const normalized = raw.replace(/\\/g, "/");
  const parts = normalized.split("/").filter(Boolean);
  const file = parts[parts.length - 1] || raw;
  if (file.length >= raw.length - 2) {
    return file.length <= 36 ? file : `…${file.slice(-34)}`;
  }
  return `…/${file}`;
}

function toWorkspacePath(raw: string) {
  let cleaned = raw.trim();
  if (/^file:/i.test(cleaned)) {
    try {
      cleaned = decodeURIComponent(cleaned.replace(/^file:\/\//i, ""));
      if (/^\/[A-Za-z]:/.test(cleaned)) cleaned = cleaned.slice(1);
    } catch {
      cleaned = cleaned.replace(/^file:\/\//i, "");
    }
  }
  cleaned = cleaned.replace(/\\/g, "/");
  const root = peekDir("")?.absolute?.replace(/\\/g, "/").replace(/\/+$/, "");
  if (root) {
    const lowerRoot = root.toLowerCase();
    const lowerPath = cleaned.toLowerCase();
    if (lowerPath === lowerRoot) return "";
    if (lowerPath.startsWith(`${lowerRoot}/`)) {
      return cleaned.slice(root.length + 1);
    }
  }
  return cleaned.replace(/^\/+/, "");
}

function openChatUrl(value: string) {
  openInBrowser(normalizeUrl(value), true);
}

function openChatPath(value: string) {
  const path = toWorkspacePath(value);
  if (!path) return;
  window.dispatchEvent(new CustomEvent("cursor-mobile-open-file", { detail: { path } }));
}

type TagTone = "url" | "path" | "slash" | "code";

function classify(value: string): TagTone {
  if (isSlashCommand(value)) return "slash";
  if (isUrlLike(value)) return "url";
  if (isPathLike(value)) return "path";
  return "code";
}

const BLUE = "text-sky-600 dark:text-sky-400";

function PlainInline({ value, tone }: { value: string; tone: TagTone }) {
  if (tone === "url") {
    return (
      <button
        type="button"
        title={value}
        onClick={() => openChatUrl(value)}
        className={`inline-flex max-w-full min-w-0 items-center justify-start text-left font-mono text-[0.95em] ${BLUE} underline-offset-2 hover:underline`}
      >
        <span className="block min-w-0 truncate">{urlLabel(value)}</span>
      </button>
    );
  }
  if (tone === "path") {
    return (
      <button
        type="button"
        title={value}
        onClick={() => openChatPath(value)}
        className={`inline-flex max-w-full min-w-0 items-center justify-start text-left font-mono text-[0.95em] ${BLUE} underline-offset-2 hover:underline`}
      >
        <span className="block min-w-0 truncate">{shortenPath(value)}</span>
      </button>
    );
  }
  return (
    <span title={value} className={`inline-block max-w-full min-w-0 truncate align-bottom font-mono text-[0.95em] ${BLUE}`}>
      {shortenPath(value)}
    </span>
  );
}

export function ChatLinkPill({ url }: { url: string }) {
  return <PlainInline value={url} tone="url" />;
}

function inlineNodes(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  const pattern = new RegExp(INLINE_PATTERN.source, INLINE_PATTERN.flags);
  while ((match = pattern.exec(text))) {
    if (match.index > last) {
      nodes.push(text.slice(last, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${index++}`;
    if (token.startsWith("`") && token.endsWith("`")) {
      const inner = token.slice(1, -1);
      nodes.push(<PlainInline key={key} value={inner} tone={classify(inner)} />);
    } else if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={key} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("[")) {
      const link = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      if (link) {
        const target = link[2];
        const tone = classify(target);
        if (tone === "url" || tone === "path") {
          nodes.push(<PlainInline key={key} value={target} tone={tone} />);
        } else {
          nodes.push(<PlainInline key={key} value={link[1]} tone="code" />);
        }
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith("http") || /^(localhost|127\.0\.0\.1)/i.test(token)) {
      nodes.push(<PlainInline key={key} value={token.replace(/[),.;]+$/g, "")} tone="url" />);
    } else {
      nodes.push(<PlainInline key={key} value={token} tone="slash" />);
    }
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export function ChatInlineText({ text }: { text: string }) {
  return <>{inlineNodes(text, "inline")}</>;
}

export function ChatRichText({ text }: { text: string }) {
  const blocks = text.split(/```/);
  const nodes: ReactNode[] = [];

  for (let i = 0; i < blocks.length; i += 1) {
    const chunk = blocks[i];
    if (i % 2 === 1) {
      const newline = chunk.indexOf("\n");
      const code = newline >= 0 ? chunk.slice(newline + 1).replace(/\n$/, "") : chunk;
      nodes.push(
        <pre
          key={`code-${i}`}
          className="overflow-x-auto rounded-xl border border-border/60 bg-muted/40 px-3 py-2.5 font-mono text-[12px] leading-5 text-foreground"
        >
          <code className="wrap-anywhere whitespace-pre-wrap">{code}</code>
        </pre>,
      );
      continue;
    }

    const paragraphs = chunk.split(/\n{2,}/);
    for (let p = 0; p < paragraphs.length; p += 1) {
      const paragraph = paragraphs[p].trim();
      if (!paragraph) continue;
      const lines = paragraph.split("\n");
      const listLike = lines.every((line) => /^\s*([-*•]|\d+[.)])\s+/.test(line));
      if (listLike) {
        nodes.push(
          <ul key={`list-${i}-${p}`} className="flex flex-col gap-1.5 pl-1 text-[15px] leading-7 text-foreground/95">
            {lines.map((line, lineIndex) => (
              <li key={lineIndex} className="flex gap-2">
                <span className="mt-[0.55em] size-1 shrink-0 rounded-full bg-muted-foreground/70" />
                <span className="min-w-0 wrap-anywhere">
                  {inlineNodes(line.replace(/^\s*([-*•]|\d+[.)])\s+/, ""), `l-${i}-${p}-${lineIndex}`)}
                </span>
              </li>
            ))}
          </ul>,
        );
        continue;
      }
      nodes.push(
        <p key={`p-${i}-${p}`} className="wrap-anywhere text-[15px] leading-7 text-foreground/95 whitespace-pre-wrap">
          {inlineNodes(paragraph, `p-${i}-${p}`)}
        </p>,
      );
    }
  }

  return <div className="flex min-w-0 flex-col gap-3">{nodes}</div>;
}
