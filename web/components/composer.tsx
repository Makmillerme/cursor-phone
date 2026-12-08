"use client";

import {
  ChevronDownIcon,
  FileIcon,
  PaperclipIcon,
  SquareIcon,
  TerminalIcon,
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
import { Textarea } from "@/components/ui/textarea";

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
  onMode: (id: string) => void;
  onConfig: (id: string, value: string) => void;
  onCommand: (name: string | null) => void;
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
  canSend,
  icon,
  label,
  photos,
  modes,
  modeId,
  configs,
  models,
  commands,
  command,
  values,
  onChange,
  onSubmit,
  onStop,
  onAttach,
  onRemove,
  onMode,
  onConfig,
  onCommand,
  spellCheck = true,
  compact = false,
}: ComposerProps) {
  const { t } = useI18n();
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [modeOpen, setModeOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const [effortOpen, setEffortOpen] = useState(false);
  const [caret, setCaret] = useState(0);
  const [menuDismissed, setMenuDismissed] = useState(false);
  const mode = modes.find((item) => item.id === modeId);
  const modelOption = configs.find((item) => item.id === "model");
  const effortOption = configs.find((item) => item.id === "reasoning_effort");
  const fastOption = configs.find((item) => item.id === "fast");
  const modelChoices = (modelOption?.options ?? []).filter((item) => {
    if (item.value === "auto" || item.value === "default") return true;
    if (models.length === 0) return true;
    return models.some((model) => model.id === item.value);
  });
  const modelValue =
    (values.model && modelChoices.some((item) => item.value === values.model)
      ? values.model
      : modelChoices[0]?.value) ?? "";
  // Auto picks model + thinking itself; edit-composer can still hold stale effort configs.
  const effortAllowed = modelValue !== "auto" && modelValue !== "default";
  const effortValue = values.reasoning_effort ?? effortOption?.options[0]?.value ?? "";
  const modelInfo = models.find((item) => item.id === modelValue);
  const modelName = choiceName(modelChoices, modelValue) || t("composer.model");
  const effortName = effortLabel(effortValue, t) || choiceName(effortOption?.options, effortValue);
  const modelLabel = modelName;
  const slashAt = activeSlashToken(value, caret);
  const leadingMatch = value.match(/^\/([A-Za-z0-9_.:-]{1,64})(?=$|[\s\n])/);
  const leadingToken = leadingMatch?.[1] ?? "";
  const leadingHits = commands.filter((item) => item.name === leadingToken);
  const current = commands.find((item) => (item.id || `${item.source || "session"}:${item.name}`) === command) ?? null;
  const recognized =
    current && current.name === leadingToken
      ? current
      : leadingHits.length === 1
        ? leadingHits[0]
        : null;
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

  function syncCaret(next = fieldRef.current?.selectionStart ?? value.length) {
    setCaret(next);
  }

  function applySlashPick(item: ComposerCommand) {
    const token = slashAt ?? activeSlashToken(value, fieldRef.current?.selectionStart ?? value.length);
    if (!token) {
      onChange(`/${item.name} `);
      onCommand(item.id || `${item.source || "session"}:${item.name}`);
      return;
    }
    const inserted = `/${item.name} `;
    const next = `${value.slice(0, token.start)}${inserted}${value.slice(token.end)}`;
    onChange(next);
    if (token.leading) {
      onCommand(item.id || `${item.source || "session"}:${item.name}`);
    }
    setMenuDismissed(false);
    requestAnimationFrame(() => {
      const pos = token.start + inserted.length;
      fieldRef.current?.focus();
      fieldRef.current?.setSelectionRange(pos, pos);
      setCaret(pos);
    });
  }

  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.style.height = "0px";
    const next = Math.min(field.scrollHeight, compact ? 96 : MAX_HEIGHT);
    field.style.height = `${Math.max(next, compact ? 40 : 48)}px`;
  }, [value, compact]);

  useEffect(() => {
    setMenuDismissed(false);
  }, [slashAt?.start, slashAt?.query]);

  useEffect(() => {
    const next = recognized ? recognized.id || `${recognized.source || "session"}:${recognized.name}` : null;
    if (next === command) return;
    onCommand(next);
  }, [recognized, command, onCommand]);

  return (
    <form
      className={cn(
        "composer flex min-w-0 flex-col gap-2 bg-background",
        compact
          ? "rounded-2xl border px-2 py-2"
          : "border-t px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]",
      )}
      onSubmit={(event) => {
        event.preventDefault();
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        if (!(submitter instanceof HTMLButtonElement)) return;
        if (submitter.dataset.send !== "true") return;
        onSubmit();
      }}
    >
      {showMenu ? (
        <div className="flex max-h-64 min-w-0 flex-col gap-1 overflow-y-auto">
          {matches.length > 0 ? (
            matches.map((item) => (
              <Button
                key={item.id || item.name}
                type="button"
                variant="ghost"
                className="h-auto min-h-11 min-w-0 justify-between gap-2 px-2 py-2"
                onClick={() => applySlashPick(item)}
              >
                <span className="flex min-w-0 flex-col items-start gap-0.5 text-left">
                  <span className="font-mono text-sm">
                    /{item.name}
                    {item.hint ? <span className="text-muted-foreground"> {item.hint}</span> : null}
                  </span>
                  {item.description ? (
                    <span className="wrap-anywhere text-xs font-normal text-muted-foreground">
                      {item.description}
                    </span>
                  ) : null}
                </span>
                <Badge variant="outline">{sourceLabel(item.source || "session", t)}</Badge>
              </Button>
            ))
          ) : (
            <p className="px-2 text-xs text-muted-foreground">
              {commands.length === 0 ? t("composer.commandsLoading") : t("composer.noCommand")}
            </p>
          )}
        </div>
      ) : null}
      {photos.length > 0 ? (
        <div className="flex max-w-full flex-wrap gap-1.5">
          {photos.map((photo) => (
            <div
              key={photo.id}
              className="flex max-w-full shrink-0 items-center gap-1.5 rounded-md border border-border/60 bg-muted/40 px-1.5 py-1"
            >
              {photo.src ? (
                <img src={photo.src} alt={photo.name} className="size-6 rounded object-cover" />
              ) : (
                <FileIcon className="size-3.5 shrink-0 text-sky-400" />
              )}
              <span className="max-w-36 truncate font-mono text-xs text-sky-300">{photo.name}</span>
              <Button type="button" variant="ghost" size="icon-xs" className="size-5" onClick={() => onRemove(photo.id)}>
                <XIcon className="size-3" />
                <span className="sr-only">{t("composer.removePhoto")}</span>
              </Button>
            </div>
          ))}
        </div>
      ) : null}
      {recognized ? (
        <div className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-amber-500/35 bg-amber-500/10 px-1.5 py-1">
          <TerminalIcon className="size-3.5 shrink-0 text-amber-400" />
          <span className="truncate font-mono text-xs text-amber-300">/{recognized.name}</span>
          <span className="text-[10px] text-muted-foreground">{sourceLabel(recognized.source || "session", t)}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="size-5"
            onClick={() => {
              if (value.startsWith(`/${recognized.name}`)) {
                onChange(value.slice(recognized.name.length + 1).replace(/^\s/, ""));
              }
              onCommand(null);
            }}
          >
            <XIcon className="size-3" />
            <span className="sr-only">{t("composer.removeCommand")}</span>
          </Button>
        </div>
      ) : null}
      <Textarea
        ref={fieldRef}
        value={value}
        enterKeyHint="send"
        onChange={(event) => {
          onChange(event.target.value);
          syncCaret(event.target.selectionStart);
        }}
        onSelect={(event) => syncCaret(event.currentTarget.selectionStart)}
        onClick={(event) => syncCaret(event.currentTarget.selectionStart)}
        onKeyUp={(event) => syncCaret(event.currentTarget.selectionStart)}
        onBlur={() => setMenuDismissed(true)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && showMenu) {
            event.preventDefault();
            setMenuDismissed(true);
            return;
          }
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (showMenu && matches.length > 0) {
            applySlashPick(matches[0]);
            return;
          }
          if (busy || !canSend) return;
          onSubmit();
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
        placeholder={recognized?.hint || (recognized ? t("composer.commandArg") : placeholder)}
        rows={1}
        spellCheck={spellCheck}
        autoCapitalize={spellCheck ? undefined : "none"}
        autoCorrect={spellCheck ? undefined : "off"}
        className={cn(
          "field-sizing-fixed w-full min-w-0 resize-none overflow-y-auto rounded-xl px-3 text-base leading-6",
          compact ? "max-h-24 min-h-10 py-2" : "max-h-32 min-h-12 py-3",
        )}
      />
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        <Sheet
          open={modeOpen}
          onOpenChange={setModeOpen}
        >
          <SheetTrigger asChild>
            <Button type="button" variant="outline" className={cn("shrink-0", compact ? "h-8 px-2 text-xs" : "h-11")}>
              {mode?.label ?? t("mode.agent")}
              <ChevronDownIcon />
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[70dvh] gap-3 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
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
          onOpenChange={setModelOpen}
        >
          <SheetTrigger asChild>
            <Button type="button" variant="ghost" className={cn("min-w-0 flex-1 justify-start px-2", compact ? "h-8 text-xs" : "h-11")}>
              <span className="truncate">{modelLabel}</span>
              <ChevronDownIcon />
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[70dvh] gap-3 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <SheetHeader>
              <SheetTitle>{t("composer.model")}</SheetTitle>
            </SheetHeader>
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
        {effortAllowed && effortOption && effortOption.options.length > 0 ? (
          <Sheet open={effortOpen} onOpenChange={setEffortOpen}>
            <SheetTrigger asChild>
              <Button type="button" variant="outline" className={cn("shrink-0 px-2", compact ? "h-8 text-xs" : "h-11")}>
                <span className="max-w-28 truncate">{effortName || t("composer.effort")}</span>
                <ChevronDownIcon />
              </Button>
            </SheetTrigger>
            <SheetContent side="bottom" className="max-h-[70dvh] gap-3 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <SheetHeader>
                <SheetTitle>{t("composer.effort")}</SheetTitle>
              </SheetHeader>
              <div className="flex flex-col gap-1">
                {effortOption.options.map((item) => (
                  <Button
                    key={item.value}
                    type="button"
                    variant={item.value === effortValue ? "secondary" : "ghost"}
                    className="h-11 justify-start"
                    onClick={() => {
                      onConfig("reasoning_effort", item.value);
                      setEffortOpen(false);
                    }}
                  >
                    {effortLabel(item.value, t) || item.name}
                  </Button>
                ))}
              </div>
            </SheetContent>
          </Sheet>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="icon"
          className={cn("shrink-0", compact ? "size-8" : "size-11")}
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          <PaperclipIcon />
          <span className="sr-only">{t("composer.addPhoto")}</span>
        </Button>
        <input
          ref={fileRef}
          type="file"
          multiple
          className="hidden"
          onChange={(event) => {
            const files = event.target.files;
            if (files && files.length > 0) onAttach(files);
            event.target.value = "";
          }}
        />
        {busy ? (
          <Button type="button" size="icon" className={cn("shrink-0", compact ? "size-8" : "size-11")} onClick={onStop}>
            <SquareIcon className="size-4" />
            <span className="sr-only">{t("chat.stop")}</span>
          </Button>
        ) : (
          <Button type="submit" data-send="true" size="icon" className={cn("shrink-0", compact ? "size-8" : "size-11")} disabled={!canSend}>
            {icon}
            <span className="sr-only">{label}</span>
          </Button>
        )}
      </div>
    </form>
  );
}
