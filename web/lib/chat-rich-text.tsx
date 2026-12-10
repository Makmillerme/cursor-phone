"use client";

import type { ReactNode } from "react";

import { openInBrowser } from "@/lib/browser-open";
import { basenameOf } from "@/lib/composer-tokens";
import { peekDir } from "@/lib/sheet-data";

const INLINE_PATTERN =
  /(`[^`]+`|\*\*((?:[^*]|\*(?!\*))+?)\*\*|\[[^\]]+\]\((?:https?:\/\/[^)\s]+|[^)\s]+)\)|@[^\s]+|https?:\/\/[^\s<]+|(?:localhost|127\.0\.0\.1)(?::\d{2,5})?(?:\/[^\s<]*)?|(?<![\w./\\:-])\/[A-Za-z0-9_.:-]+(?![\w./\\:-]))/g;

function isSlashCommand(value: string) {
  return /^\/[A-Za-z0-9_.:-]+$/.test(value.trim());
}

function slashCommandName(value: string) {
  const trimmed = value.trim();
  if (!isSlashCommand(trimmed)) return "";
  return trimmed.slice(1).toLowerCase();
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
  // Full website URLs stay complete; only file paths use shortenPath.
  const trimmed = url.trim().replace(/[),.;]+$/g, "");
  try {
    return new URL(normalizeUrl(trimmed)).href;
  } catch {
    return trimmed;
  }
}

function isAtPathRef(path: string) {
  const trimmed = path.trim();
  if (!trimmed) return false;
  if (isPathLike(trimmed)) return true;
  if (trimmed.includes("/") || trimmed.includes("\\")) return true;
  return /\.\w{1,12}$/.test(trimmed);
}

function splitTableRow(line: string) {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function MarkdownTable({ paragraph, keyId }: { paragraph: string; keyId: string }) {
  const lines = paragraph.split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  const sepIndex = lines.findIndex(isTableSeparator);
  if (sepIndex < 1) return null;
  const header = splitTableRow(lines[sepIndex - 1] ?? "");
  const rows = lines.slice(sepIndex + 1).map(splitTableRow).filter((row) => row.some(Boolean));
  const cols = Math.max(header.length, ...rows.map((row) => row.length), 1);
  const pad = (cells: string[]) => Array.from({ length: cols }, (_, i) => cells[i] ?? "");
  return (
    <div
      key={keyId}
      className="overflow-x-auto rounded-xl border border-border/60 bg-muted/20"
    >
      <table className="w-full min-w-[16rem] border-collapse text-left text-[13px] leading-5">
        <thead>
          <tr className="border-b border-border/70 bg-muted/40">
            {pad(header).map((cell, i) => (
              <th key={i} className="px-3 py-2 font-medium text-foreground">
                {inlineNodes(cell, `${keyId}-h-${i}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r} className="border-b border-border/40 last:border-b-0">
              {pad(row).map((cell, c) => (
                <td key={c} className="px-3 py-2 align-top text-foreground/90">
                  {inlineNodes(cell, `${keyId}-r-${r}-${c}`)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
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

function PlainInline({
  value,
  tone,
  label,
}: {
  value: string;
  tone: TagTone;
  label?: string;
}) {
  if (tone === "url") {
    const shown = label ?? urlLabel(value);
    return (
      <button
        type="button"
        title={value}
        onClick={() => openChatUrl(value)}
        className={`inline-flex max-w-full min-w-0 items-center justify-start text-left font-mono text-[0.95em] ${BLUE} underline-offset-2 hover:underline`}
      >
        <span className="block min-w-0 break-all">{shown}</span>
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
        <span className="block min-w-0 truncate">{label ?? shortenPath(value)}</span>
      </button>
    );
  }
  if (tone === "slash") {
    return (
      <span title={value} className={`inline-block max-w-full min-w-0 truncate align-bottom font-mono text-[0.95em] ${BLUE}`}>
        {label ?? value}
      </span>
    );
  }
  // code identifiers (`editorPath`, `openTab`) — same blue mono as paths/slash
  return (
    <span title={value} className={`inline-block max-w-full min-w-0 truncate align-bottom font-mono text-[0.95em] ${BLUE}`}>
      {label ?? value}
    </span>
  );
}

export function ChatLinkPill({ url }: { url: string }) {
  return <PlainInline value={url} tone="url" />;
}

function inlineNodes(text: string, keyPrefix: string, slashNames?: Set<string> | null): ReactNode[] {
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
      const tone = classify(inner);
      // Inside backticks: never promote slash — user/code text only.
      nodes.push(<PlainInline key={key} value={inner} tone={tone === "slash" ? "code" : tone} />);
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
    } else if (token.startsWith("@") && token.length > 1) {
      const path = token.slice(1);
      if (isAtPathRef(path)) {
        nodes.push(
          <PlainInline key={key} value={path} tone="path" label={basenameOf(path)} />,
        );
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith("http") || /^(localhost|127\.0\.0\.1)/i.test(token)) {
      nodes.push(<PlainInline key={key} value={token.replace(/[),.;]+$/g, "")} tone="url" />);
    } else if (token.startsWith("/")) {
      const name = slashCommandName(token);
      // Catalog slash commands highlight anywhere in the bubble (not only leading).
      if (name && slashNames?.has(name)) {
        nodes.push(<PlainInline key={key} value={token} tone="slash" />);
      } else {
        nodes.push(token);
      }
    } else {
      nodes.push(token);
    }
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export function ChatInlineText({
  text,
  slashCommands,
}: {
  text: string;
  /** Known slash command names; only these highlight blue when standalone. */
  slashCommands?: Iterable<string>;
}) {
  const names = slashCommands
    ? new Set([...slashCommands].map((name) => name.trim().toLowerCase()).filter(Boolean))
    : null;
  return <>{inlineNodes(text, "inline", names)}</>;
}

function errorsSummaryNodes(paragraph: string, keyPrefix: string): ReactNode[] | null {
  // Agent end-of-reply signal: red label only — «Помилки:» / «Errors:»; body stays default text.
  const match = paragraph.match(/^(Помилки|Errors)\s*:([\s\S]*)$/);
  if (!match) return null;
  const label = `${match[1]}:`;
  const rest = match[2] ?? "";
  return [
    <span key={`${keyPrefix}-errors-label`} className="font-medium text-destructive">
      {label}
    </span>,
    ...(rest ? inlineNodes(rest, keyPrefix) : []),
  ];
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
      const tableLike =
        lines.length >= 2 &&
        lines.every((line) => line.includes("|")) &&
        lines.some((line) => isTableSeparator(line));
      if (tableLike) {
        const table = MarkdownTable({ paragraph, keyId: `table-${i}-${p}` });
        if (table) {
          nodes.push(table);
          continue;
        }
      }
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
      const heading = paragraph.match(/^(#{1,3})\s+(.+)$/);
      if (heading) {
        const level = heading[1].length;
        const cls =
          level === 1
            ? "text-lg font-semibold leading-7"
            : level === 2
              ? "text-base font-semibold leading-7"
              : "text-[15px] font-semibold leading-7";
        nodes.push(
          <p key={`h-${i}-${p}`} className={`wrap-anywhere text-foreground ${cls}`}>
            {inlineNodes(heading[2].trim(), `h-${i}-${p}`)}
          </p>,
        );
        continue;
      }
      const summaryKey = `p-${i}-${p}`;
      nodes.push(
        <p key={summaryKey} className="wrap-anywhere text-[15px] leading-7 text-foreground/95 whitespace-pre-wrap">
          {errorsSummaryNodes(paragraph, summaryKey) ?? inlineNodes(paragraph, summaryKey)}
        </p>,
      );
    }
  }

  return <div className="flex min-w-0 flex-col gap-3">{nodes}</div>;
}
