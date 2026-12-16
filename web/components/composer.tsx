"use client";

import {
  ChevronDownIcon,
  FileIcon,
  ImageIcon,
  PaperclipIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "cn";

import { useI18n } from "@/components/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { ComposerChipsField, insertAtCaret } from "@/components/composer-chips-field";
import { Textarea } from "@/components/ui/textarea";
import { modelNameKey } from "@/lib/model-variant";

const MAX_HEIGHT = 128;

function effortLabel(
  value: string,
  t: ReturnType<typeof useI18n>["t"],
) {
  if (value === "none") return t("composer.effortNone");
  if (value === "low") return t("composer.effortLow");
  if (value === "medium") return t("composer.effortMedium");
  if (value === "high") return t("composer.effortHigh");
  if (value === "xhigh") return t("composer.effortXhigh");
  if (value === "max") return t("composer.effortMax");
  return value;
}

export type ComposerPhoto = {
  id: string;
  src: string;
  name: string;
};

export type ComposerMode = {
  id: string;
  label: string;
};

export type ComposerChoice = { value: string; name: string };

export type ComposerConfig = {
  id: string;
  name: string;
  options: ComposerChoice[];
};

export type ComposerModel = {
  id: string;
  name: string;
  context: number | null;
};

export type ComposerCommand = {
  id?: string;
  name: string;
  description: string;
  hint: string;
  source?: string;
};

function sourceLabel(source: string, t: ReturnType<typeof useI18n>["t"]) {
  if (source === "cursor") return "Cursor";
  if (source === "grok") return "Grok";
  if (source === "builtin") return t("composer.sourceBuiltin");
  if (source === "session") return t("composer.sourceSession");
  return source;
}

type ComposerProps = {
  value: string;
  placeholder: string;
  busy: boolean;
  canSend: boolean;
  icon: ReactNode;
  label: string;
  photos: ComposerPhoto[];
  modes: ComposerMode[];
  modeId: string;
  configs: ComposerConfig[];
  models: ComposerModel[];
  commands: ComposerCommand[];
  command: string | null;
  values: Record<string, string>;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
  onAttach: (files: FileList) => void;
  onRemove: (id: string) => void;
  onPreviewPhoto?: (photo: ComposerPhoto) => void;
  onMode: (id: string) => void;
  onConfig: (id: string, value: string) => void;
  onCommand: (name: string | null) => void;
  onCaret?: (pos: number) => void;
  spellCheck?: boolean;
  compact?: boolean;
};

function activeSlashToken(value: string, caret: number) {
  const left = value.slice(0, Math.max(0, Math.min(caret, value.length)));
  const match = left.match(/(^|[\s\n])\/([A-Za-z0-9_.:-]{0,64})$/);
  if (!match) return null;
  const name = match[2] ?? "";
  const start = left.length - name.length - 1;
  return { start, end: caret, query: name, leading: start === 0 };
}

function choiceName(options: ComposerChoice[] | undefined, value: string | undefined) {
  if (!value) return "";
  return options?.find((item) => item.value === value)?.name ?? value;
}

function rank(item: ComposerCommand, query: string) {
  if (!query) return 0;
  const name = item.name.toLowerCase();
  if (name.startsWith(query)) return 0;
  if (name.includes(query)) return 1;
  return 2;
}

function contextText(tokens: number) {
  if (tokens >= 1000 && tokens % 1000 === 0) return `${tokens / 1000}K`;
  return String(tokens);
}

export function Composer({
  value,
  placeholder,
  busy,
  canSend: _canSend,
  icon,
  label,
  photos,
  modes,
  modeId,
  configs,
  models,
  commands,
  command: _command,
  values,
  onChange,
  onSubmit,
  onStop,
  onAttach,
  onRemove,
  onPreviewPhoto,
  onMode,
  onConfig,
  onCommand,
  onCaret,
  compact = false,
}: ComposerProps) {
  const { t } = useI18n();
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const caretHintRef = useRef<number | null>(null);
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const [caret, setCaret] = useState(0);
  const [menuDismissed, setMenuDismissed] = useState(false);
  // Local buffer so each keystroke does not wait on ChatScreen/context re-render.
  const [text, setText] = useState(value);
  const [prevValue, setPrevValue] = useState(value);
  const focusedRef = useRef(false);
  /** Restore soft keyboard after sheet close only if IME was visibly open when the sheet opened. */
  const keepKeyboardRef = useRef(false);
  /** Full viewport height while IME closed — innerHeight shrinks with interactive-widget/resizes-content. */
  const viewportBaselineRef = useRef(0);
  /** Snapshot at toolbar pointer: sheet open may resize before softKeyboardOpen() is rechecked. */
  const imeVisibleRef = useRef(false);
  if (value !== prevValue) {
    setPrevValue(value);
    // While focused, ignore stale deferred parent drafts; still accept clears/send
    // and empty→restore (async draft load after remount / leave workspace).
    if (!focusedRef.current || value === "" || value === text || !text.trim()) {
      setText(value);
    }
  }
  const sendEnabled = text.trim().length > 0 || photos.length > 0;
  const mode = modes.find((item) => item.id === modeId);
  const modelOption = configs.find((item) => item.id === "model");
  const effortOption = configs.find((item) => item.id === "reasoning_effort");
  const fastOption = configs.find((item) => item.id === "fast");
  const modelChoices = (() => {
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    const rows: { value: string; name: string }[] = [];
    for (const item of modelOption?.options ?? []) {
      const id = item.value;
      if (id !== "auto" && id !== "default" && models.length > 0 && !models.some((model) => model.id === id)) {
        continue;
      }
      // auto/default are one picker row
      const idKey = id === "auto" || id === "default" ? "auto" : id;
      if (seenIds.has(idKey)) continue;
      const nameKey = modelNameKey(item.name) || idKey;
      if (seenNames.has(nameKey)) continue;
      seenIds.add(idKey);
      seenNames.add(nameKey);
      rows.push(item);
    }
    return rows;
  })();
  const modelValue =
    (values.model && modelChoices.some((item) => item.value === values.model)
      ? values.model
      : modelChoices[0]?.value) ?? "";
  const effortValue = values.reasoning_effort ?? effortOption?.options[0]?.value ?? "";
  const modelInfo = models.find((item) => item.id === modelValue);
  const modelName = choiceName(modelChoices, modelValue) || t("composer.model");
  const modelLabel = modelName;
  const slashAt = activeSlashToken(text, caret);
  const commandNames = commands.map((item) => item.name).filter(Boolean);
  const query = (slashAt?.query ?? "").toLowerCase();
  const showMenu = Boolean(slashAt) && !menuDismissed;
  const matches = showMenu
    ? commands
        .filter((item) => {
          if (!query) return true;
          return (
            item.name.toLowerCase().includes(query) || item.description.toLowerCase().includes(query)
          );
        })
        .sort((left, right) => rank(left, query) - rank(right, query) || left.name.localeCompare(right.name))
    : [];

  function syncCaret(next = caret) {
    setCaret(next);
    onCaret?.(next);
  }

  function measureSoftKeyboardOpen() {
    if (typeof window === "undefined") return false;
    const vv = window.visualViewport;
    if (!vv) return false;
    // With interactive-widget:resizes-content, innerHeight tracks the keyboard, so
    // compare against the last full-height baseline instead of innerHeight.
    const baseline =
      viewportBaselineRef.current ||
      Math.max(vv.height, window.innerHeight, window.outerHeight || 0);
    return baseline - vv.height > 120;
  }

  function focusComposerField() {
    focusedRef.current = true;
    const field = (compact ? areaRef.current : fieldRef.current) as HTMLElement | null;
    field?.focus({ preventScroll: true });
  }

  function blurComposerField() {
    focusedRef.current = false;
    keepKeyboardRef.current = false;
    imeVisibleRef.current = false;
    const field = (compact ? areaRef.current : fieldRef.current) as HTMLElement | null;
    field?.blur();
  }

  function preserveKeyboardOnToolbarPointer(event: { preventDefault(): void }) {
    // Composer panel (mode / model / attach): keep IME only when it is already visible.
    if (!focusedRef.current) return;
    const open = measureSoftKeyboardOpen();
    imeVisibleRef.current = open;
    if (open) event.preventDefault();
  }

  function onComposerSheetOpenChange(setOpen: (open: boolean) => void) {
    return (open: boolean) => {
      if (open) {
        const keep =
          focusedRef.current && (imeVisibleRef.current || measureSoftKeyboardOpen());
        keepKeyboardRef.current = keep;
        imeVisibleRef.current = keep;
        // Composer panel must not open the IME when it was closed.
        if (!keep) blurComposerField();
      }
      setOpen(open);
      // Refocus only via onCloseAutoFocus — avoid double focus / KB flicker on close.
    };
  }

  function keepComposerFocusOnClose(event: Event) {
    event.preventDefault();
    if (keepKeyboardRef.current) focusComposerField();
  }

  function commitText(next: string) {
    setText(next);
    onChange(next);
  }

  function applySlashPick(item: ComposerCommand) {
    const token = slashAt ?? activeSlashToken(text, caret);
    setMenuDismissed(true);
    onCommand(null);
    const inserted = `/${item.name} `;
    const applyCaret = (pos: number) => {
      caretHintRef.current = pos;
      requestAnimationFrame(() => {
        fieldRef.current?.focus();
        areaRef.current?.focus();
        areaRef.current?.setSelectionRange(pos, pos);
        setCaret(pos);
      });
    };
    if (!token) {
      const { next, caret: pos } = insertAtCaret(text, caret, inserted);
      commitText(next);
      applyCaret(pos);
      return;
    }
    const next = `${text.slice(0, token.start)}${inserted}${text.slice(token.end)}`;
    const pos = token.start + inserted.length;
    commitText(next);
    applyCaret(pos);
  }

  useLayoutEffect(() => {
    const field = (compact ? areaRef.current : fieldRef.current) as HTMLElement | null;
    if (!field) return;
    // Avoid height:auto / 0 while focused — Android WebView blurs and hides the keyboard.
    const min = 48;
    const max = compact ? 128 : MAX_HEIGHT;
    const focused = document.activeElement === field;
    const empty = !text.trim();
    if (focused) {
      if (empty) {
        field.style.height = `${min}px`;
        return;
      }
      // Pin to min then measure so shrink works; concrete px avoids Android blur from height:auto.
      field.style.height = `${min}px`;
      field.style.height = `${Math.min(Math.max(field.scrollHeight, min), max)}px`;
      return;
    }
    field.style.height = "auto";
    const next = empty ? min : Math.min(Math.max(field.scrollHeight, min), max);
    field.style.height = `${next}px`;
  }, [text, compact]);

  useEffect(() => {
    setMenuDismissed(false);
  }, [slashAt?.start, slashAt?.query]);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const syncBaseline = () => {
      const tall = Math.max(vv.height, window.innerHeight);
      // Grow baseline when IME is closed (unfocused or viewport recovered).
      if (!focusedRef.current || tall >= viewportBaselineRef.current - 40) {
        viewportBaselineRef.current = Math.max(viewportBaselineRef.current, tall);
      }
      if (focusedRef.current) {
        imeVisibleRef.current = measureSoftKeyboardOpen();
      }
    };
    viewportBaselineRef.current = Math.max(vv.height, window.innerHeight);
    syncBaseline();
    vv.addEventListener("resize", syncBaseline);
    window.addEventListener("resize", syncBaseline);
    return () => {
      vv.removeEventListener("resize", syncBaseline);
      window.removeEventListener("resize", syncBaseline);
    };
  }, []);

  

  return (
    <form
      className={cn(
        "composer flex min-w-0 flex-col gap-2",
        compact
          ? "rounded-2xl border border-border/70 bg-background px-2.5 py-2.5 gap-2.5 shadow-sm"
          : "bg-transparent px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]",
      )}
      onSubmit={(event) => {
        event.preventDefault();
        // Never send while generating — Stop must not race into submit.
        if (busy) return;
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        if (!(submitter instanceof HTMLButtonElement)) return;
        if (submitter.dataset.send !== "true") return;
        onSubmit();
        // Dismiss soft keyboard after send — do not reopen.
        blurComposerField();
      }}
    >
      {showMenu ? (
        <div className="min-w-0 overflow-hidden rounded-xl border border-border/70 bg-muted/30">
          <div className="max-h-[min(36dvh,11rem)] overflow-y-auto overscroll-contain">
            {matches.length > 0 ? (
              matches.slice(0, 40).map((item) => (
                <Button
                  key={item.id || item.name}
                  type="button"
                  variant="ghost"
                  className="h-9 w-full min-w-0 justify-start gap-2 rounded-none border-b border-border/40 px-2.5 last:border-b-0"
                  tabIndex={-1}
              onPointerDown={preserveKeyboardOnToolbarPointer}
                  onClick={() => applySlashPick(item)}
                >
                  <span className="min-w-0 flex-1 truncate text-left font-mono text-[13px]">
                    /{item.name}
                    {item.hint ? <span className="text-muted-foreground"> {item.hint}</span> : null}
                  </span>
                  <Badge variant="outline" className="h-5 shrink-0 px-1.5 text-[10px]">
                    {sourceLabel(item.source || "session", t)}
                  </Badge>
                </Button>
              ))
            ) : (
              <p className="px-2.5 py-2 text-xs text-muted-foreground">
                {commands.length === 0 ? t("composer.commandsLoading") : t("composer.noCommand")}
              </p>
            )}
          </div>
        </div>
      ) : null}
      <div
        className={cn(
          compact
            ? "flex min-w-0 flex-col gap-2"
            : "flex min-w-0 flex-col gap-2 rounded-2xl border border-border/70 bg-background p-1.5",
        )}
      >
      {photos.length > 0 ? (
        <div data-h-scroll className="mb-1 flex max-w-full flex-nowrap gap-1.5 overflow-x-auto overscroll-x-contain touch-pan-x pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {photos.map((photo) => (
            <div
              key={photo.id}
              className={cn(
                "flex w-max shrink-0 items-center gap-1.5 rounded-md border border-border/60 bg-muted/40",
                compact ? "px-2 py-1.5" : "px-1.5 py-1",
              )}
            >
              {photo.src ? (
                <button
                  type="button"
                  className="shrink-0 overflow-hidden rounded border border-border/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => onPreviewPhoto?.(photo)}
                >
                  <img
                    src={photo.src}
                    alt={photo.name}
                    className={cn("object-cover object-top", compact ? "size-8" : "size-6")}
                  />
                </button>
              ) : (
                <FileIcon className="size-3.5 shrink-0 text-sky-400" />
              )}
              <button
                type="button"
                className="max-w-36 truncate text-left font-mono text-xs text-sky-300"
                onClick={() => photo.src && onPreviewPhoto?.(photo)}
              >
                {photo.name}
              </button>
              <Button type="button" variant="ghost" size="icon-xs" className="size-5" onClick={() => onRemove(photo.id)}>
                <XIcon className="size-3" />
                <span className="sr-only">{t("composer.removePhoto")}</span>
              </Button>
            </div>
          ))}
        </div>
      ) : null}
      {compact ? (
        <Textarea
          ref={areaRef}
          value={text}
          enterKeyHint="enter"
          onChange={(event) => {
            commitText(event.target.value);
            syncCaret(event.target.selectionStart);
          }}
          onSelect={(event) => syncCaret(event.currentTarget.selectionStart)}
          onClick={(event) => syncCaret(event.currentTarget.selectionStart)}
          onKeyUp={(event) => syncCaret(event.currentTarget.selectionStart)}
          onFocus={() => {
            focusedRef.current = true;
            requestAnimationFrame(() => {
              imeVisibleRef.current = measureSoftKeyboardOpen();
            });
          }}
          onBlur={() => {
            focusedRef.current = false;
            imeVisibleRef.current = false;
            setMenuDismissed(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && showMenu) {
              event.preventDefault();
              setMenuDismissed(true);
              return;
            }
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            if (showMenu && matches.length > 0 && !event.shiftKey) {
              event.preventDefault();
              applySlashPick(matches[0]);
            }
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
            onAttach(transfer.files);
          }}
          placeholder={placeholder}
          rows={2}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          inputMode="text"
          data-gramm="false"
          data-gramm_editor="false"
          className="field-sizing-fixed w-full min-w-0 resize-none overflow-y-auto touch-pan-y rounded-xl border-0 bg-muted/30 px-3 text-base leading-6 shadow-none max-h-32 min-h-12 py-2.5 dark:bg-muted/30"
        />
      ) : (
        <ComposerChipsField
          fieldRef={fieldRef}
          caretHintRef={caretHintRef}
          value={text}
          commandNames={commandNames}
          placeholder={placeholder}
          onChange={(next) => {
            commitText(next);
          }}
          onFocus={() => {
            focusedRef.current = true;
            requestAnimationFrame(() => {
              imeVisibleRef.current = measureSoftKeyboardOpen();
            });
          }}
          onBlur={() => {
            focusedRef.current = false;
            imeVisibleRef.current = false;
            setMenuDismissed(true);
          }}
          onCaret={(pos) => {
            setCaret(pos);
            onCaret?.(pos);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && showMenu) {
              event.preventDefault();
              setMenuDismissed(true);
              return;
            }
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            if (showMenu && matches.length > 0 && !event.shiftKey) {
              event.preventDefault();
              applySlashPick(matches[0]);
            }
          }}
          onPasteFiles={onAttach}
          className="rounded-xl border-0 bg-transparent shadow-none"
        />
      )}
      <div className={cn("flex min-w-0 flex-wrap items-center gap-1.5", compact ? "pt-0.5" : "px-0.5 pt-1.5 pb-0.5")}>
        <Sheet
          open={modeOpen}
          onOpenChange={onComposerSheetOpenChange(setModeOpen)}
        >
          <SheetTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className={cn("shrink-0", compact ? "h-9 px-2.5 text-xs" : "h-11")}
              tabIndex={-1}
              onPointerDown={preserveKeyboardOnToolbarPointer}
            >
              {mode?.label ?? t("mode.agent")}
              <ChevronDownIcon />
            </Button>
          </SheetTrigger>
          <SheetContent
            side="bottom"
            data-composer-sheet=""
            onOpenAutoFocus={(event) => event.preventDefault()}
            onCloseAutoFocus={keepComposerFocusOnClose}
            className="max-h-[70dvh] gap-3 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            <SheetHeader>
              <SheetTitle>{t("mode.title")}</SheetTitle>
            </SheetHeader>
            <div className="flex flex-col gap-1">
              {modes.map((item) => (
                <Button
                  key={item.id}
                  type="button"
                  variant={item.id === modeId ? "secondary" : "ghost"}
                  className="h-11 justify-start"
                  tabIndex={-1}
                  onPointerDown={preserveKeyboardOnToolbarPointer}
                  onClick={() => {
                    onMode(item.id);
                    setModeOpen(false);
                  }}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          </SheetContent>
        </Sheet>
        <Sheet
          open={modelOpen}
          onOpenChange={onComposerSheetOpenChange(setModelOpen)}
        >
          <SheetTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              className={cn("min-w-0 flex-1 justify-start px-2", compact ? "h-9 text-xs" : "h-11")}
              tabIndex={-1}
              onPointerDown={preserveKeyboardOnToolbarPointer}
            >
              <span className="truncate">{modelLabel}</span>
              <ChevronDownIcon />
            </Button>
          </SheetTrigger>
          <SheetContent
            side="bottom"
            data-composer-sheet=""
            onOpenAutoFocus={(event) => event.preventDefault()}
            onCloseAutoFocus={keepComposerFocusOnClose}
            className="max-h-[70dvh] gap-3 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            <SheetTitle className="sr-only">{t("composer.model")}</SheetTitle>
            {effortOption && effortOption.options.length > 0 ? (
              <div className="flex flex-col gap-1">
                <p className="px-2 text-xs text-muted-foreground">{t("composer.effort")}</p>
                {effortOption.options.map((item) => (
                  <Button
                    key={item.value}
                    type="button"
                    variant={item.value === effortValue ? "secondary" : "ghost"}
                    className="h-11 justify-start"
                    tabIndex={-1}
                    onPointerDown={preserveKeyboardOnToolbarPointer}
                    onClick={() => onConfig("reasoning_effort", item.value)}
                  >
                    {effortLabel(item.value, t) || item.name}
                  </Button>
                ))}
              </div>
            ) : null}
            {fastOption ? (
              <div className="flex h-11 items-center gap-3">
                <span className="flex-1">{t("composer.fast")}</span>
                <Switch
                  checked={values.fast === "true"}
                  onCheckedChange={(checked) => onConfig("fast", checked ? "true" : "false")}
                />
              </div>
            ) : null}
            {modelInfo?.context ? (
              <div className="flex h-11 items-center gap-3 text-muted-foreground">
                <span className="flex-1">{t("composer.context")}</span>
                <span>{contextText(modelInfo.context)}</span>
              </div>
            ) : null}
            {modelChoices.length > 0 ? (
              <div className="flex flex-col gap-1">
                <p className="px-2 text-xs text-muted-foreground">{t("composer.model")}</p>
                {modelChoices.map((item) => (
                  <Button
                    key={item.value}
                    type="button"
                    variant={item.value === modelValue ? "secondary" : "ghost"}
                    className="h-11 justify-start"
                    tabIndex={-1}
                    onPointerDown={preserveKeyboardOnToolbarPointer}
                    onClick={() => {
                      onConfig("model", item.value);
                      setModelOpen(false);
                    }}
                  >
                    <span className="truncate">{item.name}</span>
                  </Button>
                ))}
              </div>
            ) : null}
          </SheetContent>
        </Sheet>
        <Sheet open={attachOpen} onOpenChange={onComposerSheetOpenChange(setAttachOpen)}>
          <SheetTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className={cn("shrink-0", compact ? "size-9" : "size-11")}
              tabIndex={-1}
              onPointerDown={preserveKeyboardOnToolbarPointer}
            >
              <PaperclipIcon />
              <span className="sr-only">{t("composer.addPhoto")}</span>
            </Button>
          </SheetTrigger>
          <SheetContent
            side="bottom"
            data-composer-sheet=""
            onOpenAutoFocus={(event) => event.preventDefault()}
            onCloseAutoFocus={keepComposerFocusOnClose}
            className="gap-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            <SheetTitle className="sr-only">{t("composer.addPhoto")}</SheetTitle>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <Button
                type="button"
                variant="secondary"
                className="h-16 flex-col gap-1.5 text-sm"
                tabIndex={-1}
                onPointerDown={preserveKeyboardOnToolbarPointer}
                onClick={() => galleryRef.current?.click()}
              >
                <ImageIcon className="size-6" />
                {t("composer.pickGallery")}
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="h-16 flex-col gap-1.5 text-sm"
                tabIndex={-1}
                onPointerDown={preserveKeyboardOnToolbarPointer}
                onClick={() => filesRef.current?.click()}
              >
                <FileIcon className="size-6" />
                {t("composer.pickFiles")}
              </Button>
            </div>
          </SheetContent>
        </Sheet>
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(event) => {
            const files = event.target.files;
            if (files && files.length > 0) onAttach(files);
            event.target.value = "";
            keepKeyboardRef.current = false;
            setAttachOpen(false);
            blurComposerField();
          }}
        />
        <input
          ref={filesRef}
          type="file"
          multiple
          className="hidden"
          onChange={(event) => {
            const files = event.target.files;
            if (files && files.length > 0) onAttach(files);
            event.target.value = "";
            keepKeyboardRef.current = false;
            setAttachOpen(false);
            blurComposerField();
          }}
        />
        <Button
          type="button"
          data-send={busy ? undefined : "true"}
          size="icon"
          className={cn("shrink-0", compact ? "size-9" : "size-11")}
          disabled={!busy && !sendEnabled}
          tabIndex={-1}
          onPointerDown={preserveKeyboardOnToolbarPointer}
          onClick={(event) => {
            event.preventDefault();
            if (busy) {
              onStop?.();
              return;
            }
            if (!sendEnabled) return;
            onSubmit();
            blurComposerField();
          }}
        >
          {busy ? <SquareIcon className="size-4" /> : icon}
          <span className="sr-only">{busy ? t("chat.stop") : label}</span>
        </Button>
      </div>
      </div>
    </form>
  );
}
