"use client";

import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "lucide-react";
import { useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";

import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import {
  TERM_KEY_SEQ,
  type TermKeyId,
  type TermMods,
} from "@/lib/term-keys";

const keyBtn =
  "h-8 min-w-0 flex-1 rounded-sm px-0.5 text-[10px] font-medium tabular-nums";

function keepKeyboard(event: PointerEvent | MouseEvent) {
  event.preventDefault();
}

function KeyRow({ children }: { children: ReactNode }) {
  return <div className="flex w-full min-w-0 items-stretch gap-1">{children}</div>;
}

function KeyButton({
  label,
  ariaLabel,
  onClick,
  children,
  keepFocus = true,
  onPointerDownExtra,
}: {
  label?: string;
  ariaLabel: string;
  onClick: () => void;
  children?: ReactNode;
  keepFocus?: boolean;
  onPointerDownExtra?: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={keyBtn}
      aria-label={ariaLabel}
      data-term-clipboard={keepFocus ? undefined : "1"}
      onPointerDown={(event) => {
        if (!keepFocus) {
          // Do not preventDefault — Clipboard API needs this user gesture.
          event.stopPropagation();
          onPointerDownExtra?.();
          return;
        }
        keepKeyboard(event);
      }}
      onClick={onClick}
    >
      {children ?? label}
    </Button>
  );
}

function ModToggle({
  pressed,
  label,
  ariaLabel,
  onPressedChange,
}: {
  pressed: boolean;
  label: string;
  ariaLabel: string;
  onPressedChange: (pressed: boolean) => void;
}) {
  return (
    <Toggle
      size="sm"
      variant="outline"
      pressed={pressed}
      aria-label={ariaLabel}
      className={keyBtn}
      onPressedChange={onPressedChange}
      onPointerDown={keepKeyboard}
    >
      {label}
    </Toggle>
  );
}

const F_KEYS = ["f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10", "f11", "f12"] as const;

export function TerminalKeyBar({
  mods,
  onModsChange,
  onSend,
  onCopy,
  onPaste,
  onPastePrime,
  onKeyboard,
}: {
  mods: TermMods;
  onModsChange: (next: TermMods) => void;
  onSend: (data: string) => void;
  onCopy?: () => void;
  onPaste?: () => void;
  onPastePrime?: () => void;
  onKeyboard?: () => void;
}) {
  const { t } = useI18n();
  const [page, setPage] = useState(0);
  const touchX = useRef<number | null>(null);
  const pageCount = 3;

  function sendKey(id: TermKeyId) {
    onSend(TERM_KEY_SEQ[id]);
    // Arrow/nav CSI often drops Android soft keyboard — refocus xterm input.
    if (
      id === "up" ||
      id === "down" ||
      id === "left" ||
      id === "right" ||
      id === "home" ||
      id === "end" ||
      id === "pgup" ||
      id === "pgdn"
    ) {
      queueMicrotask(() => onKeyboard?.());
    }
  }

  function go(next: number) {
    setPage(Math.max(0, Math.min(pageCount - 1, next)));
  }

  return (
    <div
      className="term-keys flex shrink-0 flex-col gap-1 border-t bg-background px-2 pb-1.5 pt-1.5"
      onPointerDown={(event) => {
        if (event.target instanceof Element && event.target.closest("[data-term-clipboard]")) return;
        keepKeyboard(event);
      }}
    >
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 shrink-0 rounded-sm"
          disabled={page <= 0}
          aria-label={t("term.keys.prevPage")}
          onPointerDown={keepKeyboard}
          onClick={() => go(page - 1)}
        >
          <ChevronLeftIcon className="size-4" />
        </Button>
        <div
          className="min-w-0 flex-1 overflow-hidden"
          onTouchStart={(event) => {
            touchX.current = event.changedTouches[0]?.clientX ?? null;
          }}
          onTouchEnd={(event) => {
            const start = touchX.current;
            touchX.current = null;
            const end = event.changedTouches[0]?.clientX;
            if (start == null || end == null) return;
            const delta = end - start;
            if (Math.abs(delta) < 40) return;
            go(delta < 0 ? page + 1 : page - 1);
          }}
        >
          <div
            className="flex w-[300%] transition-transform duration-200 ease-out"
            style={{ transform: `translateX(-${(page * 100) / pageCount}%)` }}
          >
            <div className="flex w-1/3 shrink-0 flex-col gap-1 px-0.5">
              <KeyRow>
                <ModToggle
                  pressed={mods.ctrl}
                  label="Ctrl"
                  ariaLabel={t("term.keys.ctrl")}
                  onPressedChange={(pressed) => onModsChange({ ...mods, ctrl: pressed })}
                />
                <ModToggle
                  pressed={mods.alt}
                  label="Alt"
                  ariaLabel={t("term.keys.alt")}
                  onPressedChange={(pressed) => onModsChange({ ...mods, alt: pressed })}
                />
                <ModToggle
                  pressed={mods.shift}
                  label="Shift"
                  ariaLabel={t("term.keys.shift")}
                  onPressedChange={(pressed) => onModsChange({ ...mods, shift: pressed })}
                />
                <ModToggle
                  pressed={mods.caps}
                  label="Caps"
                  ariaLabel={t("term.keys.caps")}
                  onPressedChange={(pressed) => onModsChange({ ...mods, caps: pressed })}
                />
                <KeyButton
                  ariaLabel={t("term.keys.copy")}
                  label="Copy"
                  keepFocus={false}
                  onClick={() => onCopy?.()}
                />
                <KeyButton
                  ariaLabel={t("term.keys.paste")}
                  label="Paste"
                  keepFocus={false}
                  onPointerDownExtra={() => onPastePrime?.()}
                  onClick={() => onPaste?.()}
                />
                <KeyButton
                  ariaLabel={t("term.keys.keyboard")}
                  label="Kb"
                  keepFocus={false}
                  onClick={() => onKeyboard?.()}
                />
              </KeyRow>
              <KeyRow>
                <KeyButton ariaLabel={t("term.keys.esc")} label="Esc" onClick={() => sendKey("esc")} />
                <KeyButton ariaLabel={t("term.keys.tab")} label="Tab" onClick={() => sendKey("tab")} />
                <KeyButton ariaLabel={t("term.keys.bksp")} label="Bksp" onClick={() => sendKey("bksp")} />
                <KeyButton ariaLabel={t("term.keys.del")} label="Del" onClick={() => sendKey("del")} />
                <KeyButton ariaLabel={t("term.keys.enter")} label="Enter" onClick={() => sendKey("enter")} />
              </KeyRow>
            </div>
            <div className="flex w-1/3 shrink-0 flex-col gap-1 px-0.5">
              <KeyRow>
                <KeyButton ariaLabel={t("term.keys.home")} label="Home" onClick={() => sendKey("home")} />
                <KeyButton ariaLabel={t("term.keys.up")} onClick={() => sendKey("up")}>
                  <ArrowUpIcon className="size-3.5" />
                </KeyButton>
                <KeyButton ariaLabel={t("term.keys.end")} label="End" onClick={() => sendKey("end")} />
                <KeyButton ariaLabel={t("term.keys.pgup")} label="PgUp" onClick={() => sendKey("pgup")} />
              </KeyRow>
              <KeyRow>
                <KeyButton ariaLabel={t("term.keys.left")} onClick={() => sendKey("left")}>
                  <ArrowLeftIcon className="size-3.5" />
                </KeyButton>
                <KeyButton ariaLabel={t("term.keys.down")} onClick={() => sendKey("down")}>
                  <ArrowDownIcon className="size-3.5" />
                </KeyButton>
                <KeyButton ariaLabel={t("term.keys.right")} onClick={() => sendKey("right")}>
                  <ArrowRightIcon className="size-3.5" />
                </KeyButton>
                <KeyButton ariaLabel={t("term.keys.pgdn")} label="PgDn" onClick={() => sendKey("pgdn")} />
              </KeyRow>
            </div>
            <div className="flex w-1/3 shrink-0 flex-col gap-1 px-0.5">
              <KeyRow>
                {F_KEYS.slice(0, 6).map((id) => (
                  <KeyButton
                    key={id}
                    ariaLabel={t(`term.keys.${id}`)}
                    label={id.toUpperCase()}
                    onClick={() => sendKey(id)}
                  />
                ))}
              </KeyRow>
              <KeyRow>
                {F_KEYS.slice(6).map((id) => (
                  <KeyButton
                    key={id}
                    ariaLabel={t(`term.keys.${id}`)}
                    label={id.toUpperCase()}
                    onClick={() => sendKey(id)}
                  />
                ))}
              </KeyRow>
            </div>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 shrink-0 rounded-sm"
          disabled={page >= pageCount - 1}
          aria-label={t("term.keys.nextPage")}
          onPointerDown={keepKeyboard}
          onClick={() => go(page + 1)}
        >
          <ChevronRightIcon className="size-4" />
        </Button>
      </div>
      <div className="flex items-center justify-center gap-1.5">
        {Array.from({ length: pageCount }, (_, index) => (
          <span
            key={index}
            className={`size-1.5 rounded-sm ${
              page === index ? "bg-foreground" : "bg-muted-foreground/40"
            }`}
          />
        ))}
      </div>
    </div>
  );
}
