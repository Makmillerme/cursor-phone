"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

import { basenameOf, tokenizeComposer } from "@/lib/composer-tokens";
import { cn } from "@/lib/utils";

type Props = {
  value: string;
  commandNames: string[];
  placeholder?: string;
  compact?: boolean;
  className?: string;
  onChange: (value: string) => void;
  onCaret?: (caret: number) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  onKeyDown?: (event: React.KeyboardEvent<HTMLDivElement>) => void;
  onPasteFiles?: (files: FileList) => void;
  fieldRef?: React.MutableRefObject<HTMLDivElement | null>;
  /** When set, next external value sync places caret here instead of reading the old DOM. */
  caretHintRef?: React.MutableRefObject<number | null>;
};

function serializeNode(root: HTMLElement) {
  let out = "";
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent ?? "";
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    const chip = node.dataset.chip;
    if (chip === "file" && node.dataset.path) {
      out += `@${node.dataset.path}`;
      return;
    }
    if (chip === "command" && node.dataset.name) {
      out += `/${node.dataset.name}`;
      return;
    }
    if (node.tagName === "BR") {
      out += "\n";
      return;
    }
    for (const child of Array.from(node.childNodes)) walk(child);
  };
  walk(root);
  return out.replace(/\u00a0/g, " ");
}

function caretOffset(root: HTMLElement): number {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return serializeNode(root).length;
  const range = sel.getRangeAt(0);
  const pre = range.cloneRange();
  pre.selectNodeContents(root);
  pre.setEnd(range.endContainer, range.endOffset);
  const probe = document.createElement("div");
  probe.appendChild(pre.cloneContents());
  return serializeNode(probe).length;
}

function placeCaret(root: HTMLElement, offset: number) {
  const sel = window.getSelection();
  if (!sel) return;
  let remaining = Math.max(0, offset);
  const walk = (node: Node): boolean => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? "";
      if (remaining <= text.length) {
        const range = document.createRange();
        range.setStart(node, remaining);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        return true;
      }
      remaining -= text.length;
      return false;
    }
    if (node instanceof HTMLElement) {
      const chip = node.dataset.chip;
      if (chip === "file" && node.dataset.path) {
        const len = node.dataset.path.length + 1;
        if (remaining <= len) {
          const range = document.createRange();
          range.setStartAfter(node);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
          return true;
        }
        remaining -= len;
        return false;
      }
      if (chip === "command" && node.dataset.name) {
        const len = node.dataset.name.length + 1;
        if (remaining <= len) {
          const range = document.createRange();
          range.setStartAfter(node);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
          return true;
        }
        remaining -= len;
        return false;
      }
      if (node.tagName === "BR") {
        if (remaining <= 1) {
          const range = document.createRange();
          range.setStartAfter(node);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
          return true;
        }
        remaining -= 1;
        return false;
      }
    }
    for (const child of Array.from(node.childNodes)) {
      if (walk(child)) return true;
    }
    return false;
  };
  if (!walk(root)) {
    const range = document.createRange();
    range.selectNodeContents(root);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }
}

function renderTokens(root: HTMLElement, value: string, commandNames: string[]) {
  const tokens = tokenizeComposer(value, commandNames);
  root.replaceChildren();
  for (const token of tokens) {
    if (token.kind === "text") {
      const parts = token.value.split("\n");
      parts.forEach((part, index) => {
        if (index > 0) root.appendChild(document.createElement("br"));
        if (part) root.appendChild(document.createTextNode(part));
      });
      continue;
    }
    if (token.kind === "file") {
      const chip = document.createElement("span");
      chip.dataset.chip = "file";
      chip.dataset.path = token.path;
      chip.contentEditable = "false";
      chip.className =
        "mx-0.5 inline-flex max-w-[12rem] items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/10 px-1.5 py-0.5 align-baseline font-mono text-xs text-sky-300";
      chip.title = token.path;
      const label = document.createElement("span");
      label.className = "truncate";
      label.textContent = basenameOf(token.path);
      chip.appendChild(label);
      root.appendChild(chip);
      continue;
    }
    const chip = document.createElement("span");
    chip.dataset.chip = "command";
    chip.dataset.name = token.name;
    chip.contentEditable = "false";
    chip.className =
      "mx-0.5 inline-flex max-w-[12rem] items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 align-baseline font-mono text-xs text-amber-300";
    chip.title = `/${token.name}`;
    chip.textContent = `/${token.name}`;
    root.appendChild(chip);
  }
  // Keep truly empty so placeholder (data-empty) can show — no leftover text/br nodes.
}

function isVisuallyEmpty(value: string) {
  return !value.replace(/ /g, " ").trim();
}

function syncEmptyState(el: HTMLElement, value: string) {
  if (isVisuallyEmpty(value)) {
    if (el.childNodes.length) el.replaceChildren();
    el.setAttribute("data-empty", "");
    return true;
  }
  el.removeAttribute("data-empty");
  return false;
}

export function ComposerChipsField({
  value,
  commandNames,
  placeholder,
  compact,
  className,
  onChange,
  onCaret,
  onFocus,
  onBlur,
  onKeyDown,
  onPasteFiles,
  fieldRef,
  caretHintRef,
}: Props) {
  const localRef = useRef<HTMLDivElement | null>(null);
  const skipSync = useRef(false);
  const namesKey = commandNames.join("\0");

  useEffect(() => {
    if (fieldRef) fieldRef.current = localRef.current;
    const el = localRef.current;
    if (!el) return;
    // div HTMLAttributes has no autoComplete/autoCorrect — set for mobile keyboards.
    el.setAttribute("autocomplete", "off");
    el.setAttribute("autocorrect", "off");
    el.setAttribute("autocapitalize", "none");
  }, [fieldRef]);

  useLayoutEffect(() => {
    const el = localRef.current;
    if (!el) return;
    if (skipSync.current) {
      skipSync.current = false;
      return;
    }
    if (serializeNode(el) === value) {
      syncEmptyState(el, value);
      return;
    }
    const hinted = caretHintRef?.current;
    if (hinted != null && caretHintRef) caretHintRef.current = null;
    const caret =
      hinted != null
        ? hinted
        : document.activeElement === el
          ? caretOffset(el)
          : value.length;
    renderTokens(el, value, commandNames);
    const empty = syncEmptyState(el, value);
    if (!empty && (document.activeElement === el || hinted != null)) placeCaret(el, caret);
    else if (empty && document.activeElement === el) placeCaret(el, 0);
  }, [value, namesKey, commandNames, caretHintRef]);

  return (
    <div
      ref={localRef}
      role="textbox"
      aria-multiline="true"
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      data-gramm="false"
      data-gramm_editor="false"
      data-placeholder={placeholder || ""}
      {...(isVisuallyEmpty(value) ? { "data-empty": "" as const } : {})}
      className={cn(
        "field-sizing-fixed w-full min-w-0 overflow-y-auto touch-pan-y whitespace-pre-wrap break-words px-3 text-base leading-6 outline-none",
        "data-[empty]:before:pointer-events-none data-[empty]:before:text-muted-foreground data-[empty]:before:content-[attr(data-placeholder)]",
        compact ? "max-h-28 min-h-12 py-2.5" : "max-h-32 min-h-12 py-3",
        className,
      )}
      onFocus={() => onFocus?.()}
      onBlur={() => onBlur?.()}
      onInput={() => {
        const el = localRef.current;
        if (!el) return;
        skipSync.current = true;
        let next = serializeNode(el);
        if (isVisuallyEmpty(next)) {
          next = "";
          syncEmptyState(el, next);
        } else {
          el.removeAttribute("data-empty");
        }
        onChange(next);
        onCaret?.(caretOffset(el));
      }}
      onKeyUp={() => {
        const el = localRef.current;
        if (el) onCaret?.(caretOffset(el));
      }}
      onClick={() => {
        const el = localRef.current;
        if (el) onCaret?.(caretOffset(el));
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);
      }}
      onPaste={(event) => {
        const clipboard = event.clipboardData;
        if (!clipboard) return;
        const files: File[] = [];
        for (const item of clipboard.items) {
          if (item.kind !== "file") continue;
          const file = item.getAsFile();
          if (file && file.size > 0) files.push(file);
        }
        if (files.length === 0) {
          for (const file of clipboard.files) {
            if (file.size > 0) files.push(file);
          }
        }
        if (files.length === 0) return;
        event.preventDefault();
        const transfer = new DataTransfer();
        for (const file of files) transfer.items.add(file);
        onPasteFiles?.(transfer.files);
      }}
    />
  );
}

export function insertAtCaret(value: string, caret: number, insert: string) {
  const start = Math.max(0, Math.min(caret, value.length));
  return {
    next: `${value.slice(0, start)}${insert}${value.slice(start)}`,
    caret: start + insert.length,
  };
}
