"use client";

import { ChevronDownIcon, ImagePlusIcon, XIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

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

const EFFORT_LABEL: Record<string, string> = {
  low: "Низький",
  medium: "Середній",
  high: "Високий",
  xhigh: "Дуже високий",
};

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

function sourceLabel(source: string) {
  if (source === "cursor") return "Cursor";
  if (source === "grok") return "Grok";
  if (source === "builtin") return "команда";
  if (source === "session") return "сесія";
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
  onAttach: (files: FileList) => void;
  onRemove: (id: string) => void;
  onMode: (id: string) => void;
  onConfig: (id: string, value: string) => void;
  onCommand: (name: string | null) => void;
  spellCheck?: boolean;
};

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
  onAttach,
  onRemove,
  onMode,
  onConfig,
  onCommand,
  spellCheck = true,
}: ComposerProps) {
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [modeOpen, setModeOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const mode = modes.find((item) => item.id === modeId);
  const modelOption = configs.find((item) => item.id === "model");
  const effortOption = configs.find((item) => item.id === "reasoning_effort");
  const fastOption = configs.find((item) => item.id === "fast");
  const modelValue = values.model ?? modelOption?.options[0]?.value ?? "";
  const effortValue = values.reasoning_effort ?? effortOption?.options[0]?.value ?? "";
  const modelInfo = models.find((item) => item.id === modelValue);
  const modelName = choiceName(modelOption?.options, modelValue) || "Модель";
  const effortName = EFFORT_LABEL[effortValue] || choiceName(effortOption?.options, effortValue);
  const modelLabel = effortName ? `${modelName} ${effortName}` : modelName;
  const slash = value.startsWith("/") && !value.includes(" ") && !value.includes("\n");
  const token = value.match(/^\/([A-Za-z0-9_.:-]{1,64})(?=$|[\s\n])/)?.[1] ?? "";
  const query = (slash ? value.slice(1) : token).toLowerCase();
  const hits = commands.filter((item) => item.name === token);
  const current = commands.find((item) => (item.id || `${item.source || "session"}:${item.name}`) === command) ?? null;
  const recognized = current && current.name === token ? current : hits.length === 1 ? hits[0] : null;
  const showMenu = value.startsWith("/") && (slash || hits.length > 1);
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

  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.style.height = "0px";
    const next = Math.min(field.scrollHeight, MAX_HEIGHT);
    field.style.height = `${Math.max(next, 48)}px`;
  }, [value]);

  useEffect(() => {
    const next = recognized ? recognized.id || `${recognized.source || "session"}:${recognized.name}` : null;
    if (next === command) return;
    onCommand(next);
  }, [recognized, command, onCommand]);

  return (
    <form
      className="composer flex min-w-0 flex-col gap-2 border-t bg-background px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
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
                onClick={() => {
                  onChange(`/${item.name} `);
                  onCommand(item.id || `${item.source || "session"}:${item.name}`);
                  fieldRef.current?.focus();
                }}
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
                <Badge variant="outline">{sourceLabel(item.source || "session")}</Badge>
              </Button>
            ))
          ) : (
            <p className="px-2 text-xs text-muted-foreground">
              {commands.length === 0 ? "Команди завантажуються" : "Немає такої команди"}
            </p>
          )}
        </div>
      ) : null}
      {photos.length > 0 ? (
        <div className="flex max-w-full gap-2 overflow-x-auto">
          {photos.map((photo) => (
            <div key={photo.id} className="flex shrink-0 items-center gap-1 rounded-lg border p-1">
              <img src={photo.src} alt={photo.name} className="h-12 w-12 rounded-md object-cover" />
              <Button type="button" variant="ghost" size="icon-xs" onClick={() => onRemove(photo.id)}>
                <XIcon />
                <span className="sr-only">Прибрати фото</span>
              </Button>
            </div>
          ))}
        </div>
      ) : null}
      {recognized ? (
        <Badge variant="secondary" className="max-w-full">
          <span className="truncate">/{recognized.name}</span>
          <span className="text-muted-foreground">{sourceLabel(recognized.source || "session")}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => {
              if (value.startsWith(`/${recognized.name}`)) {
                onChange(value.slice(recognized.name.length + 1).replace(/^\s/, ""));
              }
              onCommand(null);
            }}
          >
            <XIcon />
            <span className="sr-only">Прибрати команду</span>
          </Button>
        </Badge>
      ) : null}
      <Textarea
        ref={fieldRef}
        value={value}
        enterKeyHint="enter"
        onChange={(event) => onChange(event.target.value)}
        placeholder={recognized?.hint || (recognized ? "Аргумент команди" : placeholder)}
        rows={1}
        spellCheck={spellCheck}
        autoCapitalize={spellCheck ? undefined : "none"}
        autoCorrect={spellCheck ? undefined : "off"}
        className="field-sizing-fixed max-h-32 min-h-12 w-full min-w-0 resize-none overflow-y-auto rounded-xl px-3 py-3 text-base leading-6"
      />
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        <Sheet
          open={modeOpen}
          onOpenChange={setModeOpen}
        >
          <SheetTrigger asChild>
            <Button type="button" variant="outline" className="h-11 shrink-0">
              {mode?.label ?? "Агент"}
              <ChevronDownIcon />
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[70dvh] gap-3 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <SheetHeader>
              <SheetTitle>Режим</SheetTitle>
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
            <Button type="button" variant="ghost" className="h-11 min-w-0 flex-1 justify-start px-2">
              <span className="truncate">{modelLabel}</span>
              <ChevronDownIcon />
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[70dvh] gap-3 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <SheetHeader>
              <SheetTitle>Модель</SheetTitle>
            </SheetHeader>
            {fastOption ? (
              <div className="flex h-11 items-center gap-3">
                <span className="flex-1">Швидко</span>
                <Switch
                  checked={values.fast === "true"}
                  onCheckedChange={(checked) => onConfig("fast", checked ? "true" : "false")}
                />
              </div>
            ) : null}
            {modelInfo?.context ? (
              <div className="flex h-11 items-center gap-3 text-muted-foreground">
                <span className="flex-1">Контекст</span>
                <span>{contextText(modelInfo.context)}</span>
              </div>
            ) : null}
            {effortOption ? (
              <div className="flex flex-col gap-1">
                <p className="px-2 text-xs text-muted-foreground">Зусилля</p>
                {effortOption.options.map((item) => (
                  <Button
                    key={item.value}
                    type="button"
                    variant={item.value === effortValue ? "secondary" : "ghost"}
                    className="h-11 justify-start"
                    onClick={() => onConfig("reasoning_effort", item.value)}
                  >
                    {EFFORT_LABEL[item.value] || item.name}
                  </Button>
                ))}
              </div>
            ) : null}
            {modelOption ? (
              <div className="flex flex-col gap-1">
                <p className="px-2 text-xs text-muted-foreground">Модель</p>
                {modelOption.options.map((item) => (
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
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 shrink-0"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          <ImagePlusIcon />
          <span className="sr-only">Додати фото</span>
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(event) => {
            const files = event.target.files;
            if (files && files.length > 0) onAttach(files);
            event.target.value = "";
          }}
        />
        <Button type="submit" data-send="true" size="icon" className="size-11 shrink-0" disabled={busy || !canSend}>
          {icon}
          <span className="sr-only">{label}</span>
        </Button>
      </div>
    </form>
  );
}
