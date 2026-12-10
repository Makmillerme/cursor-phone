"use client";

import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { PlusIcon, XIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n-provider";
import { TerminalKeyBar } from "@/components/terminal-key-bar";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { applyTermMods, EMPTY_TERM_MODS, termModsChanged, type TermMods } from "@/lib/term-keys";
import { registerAppBackHandler } from "@/lib/stay-in-app-back";
import { attachTermTouch } from "@/lib/term-touch";

import "@xterm/xterm/css/xterm.css";

type TermMeta = {
  id: string;
  kind: "user" | "agent";
  title: string;
  command: string | null;
  running: boolean;
};

type TermTab = TermMeta & { label: string };

function nextUserLabel(labels: Map<string, string>, terminals: TermMeta[]) {
  const used = new Set<number>();
  for (const item of terminals) {
    if (item.kind !== "user") continue;
    const value = Number(labels.get(item.id));
    if (Number.isFinite(value) && value > 0) used.add(value);
  }
  let n = 1;
  while (used.has(n)) n += 1;
  return String(n);
}

export type TermClipboardApi = {
  copy: () => Promise<void>;
  paste: () => Promise<void>;
  /** Call synchronously from pointerdown so Clipboard API keeps user activation. */
  primePaste: () => void;
  /** Opt-in soft keyboard — short tap or Kb button. */
  focus: () => void;
};

function TermPane({
  id,
  active,
  readOnly,
  modsRef,
  onModsChange,
  injectRef,
  clipboardRef,
}: {
  id: string;
  active: boolean;
  readOnly?: boolean;
  modsRef?: { current: TermMods };
  onModsChange?: (next: TermMods) => void;
  injectRef?: { current: ((data: string) => void) | null };
  clipboardRef?: { current: TermClipboardApi | null };
}) {
  const { t } = useI18n();
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<(() => void) | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  const onModsChangeRef = useRef(onModsChange);
  onModsChangeRef.current = onModsChange;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const styles = getComputedStyle(document.documentElement);
    const background = styles.getPropertyValue("--background").trim() || "oklch(0.145 0 0)";
    const foreground = styles.getPropertyValue("--foreground").trim() || "oklch(0.985 0 0)";
    const muted = styles.getPropertyValue("--muted").trim() || "oklch(0.269 0 0)";
    // xterm draws on canvas and does not resolve CSS var() — pass the resolved next/font family.
    const jetbrains = styles.getPropertyValue("--font-jetbrains").trim();
    const fontFamily = jetbrains
      ? `${jetbrains}, ui-monospace, monospace`
      : "\"JetBrains Mono\", ui-monospace, monospace";
    const terminal = new Terminal({
      cursorBlink: !readOnly,
      disableStdin: Boolean(readOnly),
      rightClickSelectsWord: true,
      fontFamily,
      fontSize: 12,
      fontWeight: "400",
      fontWeightBold: "600",
      lineHeight: 1.2,
      letterSpacing: 0,
      smoothScrollDuration: 120,
      overviewRuler: { width: 0.01 },
      theme: {
        background,
        foreground,
        cursor: foreground,
        selectionBackground: muted,
        black: muted,
      },
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(host);
    fit.fit();
    termRef.current = terminal;
    const focusInput = () => {
      if (!activeRef.current || readOnly) return;
      terminal.options.disableStdin = false;
      terminal.focus();
      const area =
        (host.querySelector("textarea.xterm-helper-textarea") as HTMLTextAreaElement | null) ??
        (host.querySelector("textarea") as HTMLTextAreaElement | null);
      if (area) {
        area.focus({ preventScroll: true });
      }
      reveal();
    };
    const detachTouch = attachTermTouch(terminal, host, {
      // Scroll/select for user and agent panes; keyboard only when writable.
      enabled: () => activeRef.current,
      onRequestFocus: focusInput,
    });
    const atBottom = () =>
      terminal.buffer.active.baseY === terminal.buffer.active.viewportY;
    const helper = host.querySelector("textarea");
    const reveal = () => {
      if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
    };
    helper?.addEventListener("focus", reveal);

    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    let lastHostW = 0;
    let lastHostH = 0;
    let lastRows = 0;
    let lastCols = 0;
    let pendingRows = 0;
    let pendingCols = 0;
    let lastPushAt = 0;
    let firstResize = true;
    const pushResize = (rows: number, cols: number) => {
      lastRows = rows;
      lastCols = cols;
      pendingRows = rows;
      pendingCols = cols;
      lastPushAt = Date.now();
      void fetch("/api/pty", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resize", id, rows, cols }),
      }).catch(() => undefined);
    };
    const nearLast = (rows: number, cols: number) =>
      Math.abs(rows - lastRows) <= 1 && Math.abs(cols - lastCols) <= 1;
    const resize = () => {
      if (!activeRef.current) return;
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (width < 8 || height < 8) return;
      const hostChanged = width !== lastHostW || height !== lastHostH;
      if (hostChanged) {
        lastHostW = width;
        lastHostH = height;
        fit.fit();
        if (atBottom()) terminal.scrollToBottom();
      }
      if (readOnly) return;
      const rows = Math.max(terminal.rows, 8);
      const cols = Math.max(terminal.cols, 40);
      if (rows === lastRows && cols === lastCols) return;
      if (rows === pendingRows && cols === pendingCols) return;
      if (!firstResize && nearLast(rows, cols) && Date.now() - lastPushAt < 900) return;
      if (firstResize) {
        firstResize = false;
        pushResize(rows, cols);
        return;
      }
      pendingRows = rows;
      pendingCols = cols;
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resizeTimer = null;
        if (!activeRef.current) return;
        const nextRows = Math.max(terminal.rows, 8);
        const nextCols = Math.max(terminal.cols, 40);
        if (nextRows === lastRows && nextCols === lastCols) {
          pendingRows = lastRows;
          pendingCols = lastCols;
          return;
        }
        if (nearLast(nextRows, nextCols) && Date.now() - lastPushAt < 900) {
          pendingRows = lastRows;
          pendingCols = lastCols;
          return;
        }
        pushResize(nextRows, nextCols);
      }, 400);
    };
    resize();
    fitRef.current = resize;
    // Flex layout often settles after first paint — re-fit so cells are not giant.
    const refit = () => {
      if (termRef.current === terminal) resize();
    };
    requestAnimationFrame(() => requestAnimationFrame(refit));
    window.setTimeout(refit, 120);
    if (document.fonts) {
      void document.fonts.ready.then(refit);
    }
    const observer = new ResizeObserver(resize);
    observer.observe(host);

    const source = new EventSource(`/api/pty?id=${encodeURIComponent(id)}`);
    source.onmessage = (event) => {
      const body = JSON.parse(event.data) as { text?: string };
      if (body.text) {
        const stick = atBottom();
        terminal.write(body.text, () => {
          if (stick) terminal.scrollToBottom();
        });
      }
    };
    let inputBuf = "";
    let inputTimer: ReturnType<typeof setTimeout> | null = null;
    const sendInput = (data: string) => {
      void fetch("/api/pty", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "input", id, data }),
      }).then(async (response) => {
        if (response.ok) return;
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        toast.error(body.error || t("term.inputFail"));
      });
    };
    const flushInput = () => {
      if (inputTimer) {
        clearTimeout(inputTimer);
        inputTimer = null;
      }
      if (!inputBuf) return;
      const chunk = inputBuf;
      inputBuf = "";
      sendInput(chunk);
    };
    const queueInput = (data: string, urgent = false) => {
      if (!data || !activeRef.current) return;
      inputBuf += data;
      if (urgent || (data.length === 1 ? data.charCodeAt(0) < 32 : /[\r\n\x03\x04\x1b]/.test(data))) {
        flushInput();
        return;
      }
      if (!inputTimer) inputTimer = setTimeout(flushInput, 64);
    };
    if (injectRef) {
      injectRef.current = (data: string) => {
        if (!activeRef.current) return;
        reveal();
        queueInput(data, true);
      };
    }
    if (clipboardRef) {
      let primedRead: Promise<string | null> | null = null;
      const fallbackCopy = (text: string) => {
        const area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.left = "-9999px";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        area.remove();
        return ok;
      };
      const pasteViaHelper = () =>
        new Promise<string | null>((resolve) => {
          const helper =
            (host.querySelector("textarea.xterm-helper-textarea") as HTMLTextAreaElement | null) ??
            (host.querySelector("textarea") as HTMLTextAreaElement | null);
          if (!helper) {
            resolve(null);
            return;
          }
          let settled = false;
          const finish = (value: string | null) => {
            if (settled) return;
            settled = true;
            helper.removeEventListener("paste", onPaste, true);
            resolve(value);
          };
          const onPaste = (event: ClipboardEvent) => {
            event.preventDefault();
            event.stopPropagation();
            finish(event.clipboardData?.getData("text/plain") ?? "");
          };
          helper.addEventListener("paste", onPaste, true);
          terminal.focus();
          helper.focus();
          try {
            document.execCommand("paste");
          } catch {
            /* often blocked; listener may still not fire */
          }
          window.setTimeout(() => finish(null), 120);
        });
      clipboardRef.current = {
        focus: () => {
          focusInput();
        },
        primePaste: () => {
          if (!navigator.clipboard?.readText) {
            primedRead = Promise.resolve(null);
            return;
          }
          primedRead = navigator.clipboard.readText().then(
            (text) => text,
            () => null,
          );
        },
        copy: async () => {
          const selected = terminal.getSelection().trimEnd();
          const text =
            selected ||
            (() => {
              const buf = terminal.buffer.active;
              const start = Math.max(0, buf.baseY + buf.cursorY - 40);
              const end = buf.baseY + buf.cursorY + 1;
              const lines: string[] = [];
              for (let i = start; i < end; i += 1) {
                lines.push(buf.getLine(i)?.translateToString(true) ?? "");
              }
              return lines.join("\n").trimEnd();
            })();
          if (!text) {
            toast.message(t("term.copyEmpty"));
            return;
          }
          try {
            await navigator.clipboard.writeText(text);
            toast.success(t("term.copyOk"));
          } catch {
            if (fallbackCopy(text)) toast.success(t("term.copyOk"));
            else toast.error(t("term.copyFail"));
          }
        },
        paste: async () => {
          if (!activeRef.current || readOnly) return;
          const pending = primedRead;
          primedRead = null;
          let text = pending ? await pending : null;
          if (text == null && navigator.clipboard?.readText) {
            try {
              text = await navigator.clipboard.readText();
            } catch {
              text = null;
            }
          }
          if (!text) text = await pasteViaHelper();
          if (text) {
            terminal.paste(text);
            terminal.focus();
            return;
          }
          terminal.focus();
          toast.message(t("term.pasteHint"));
        },
      };
    }
    const subscription = readOnly
      ? null
      : terminal.onData((raw) => {
          if (!activeRef.current) return;
          reveal();
          let data = raw;
          if (modsRef) {
            const applied = applyTermMods(raw, modsRef.current);
            data = applied.data;
            if (termModsChanged(applied.mods, modsRef.current)) {
              modsRef.current = applied.mods;
              onModsChangeRef.current?.(applied.mods);
            }
          }
          if (data === "\x03" && terminal.getSelection()) {
            void clipboardRef?.current?.copy();
            return;
          }
          queueInput(data);
        });

    return () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      if (inputTimer) clearTimeout(inputTimer);
      if (inputBuf && activeRef.current) sendInput(inputBuf);
      inputBuf = "";
      detachTouch();
      if (injectRef) injectRef.current = null;
      if (clipboardRef) clipboardRef.current = null;
      helper?.removeEventListener("focus", reveal);
      subscription?.dispose();
      source.close();
      observer.disconnect();
      terminal.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
  }, [id, readOnly, t]);

  useEffect(() => {
    const terminal = termRef.current;
    if (!terminal) return;
    if (!active) {
      terminal.blur();
      if (!readOnly) terminal.options.disableStdin = true;
      return;
    }
    if (!readOnly) terminal.options.disableStdin = false;
    fitRef.current?.();
    // Soft keyboard is opt-in: short tap or Kb — do not focus on tab activate.
  }, [active, readOnly]);

  return (
    <div
      ref={hostRef}
      className="min-h-0 w-full flex-1 overflow-hidden overscroll-none touch-none"
      onPointerDown={(event) => {
        if (!active || readOnly) return;
        // Touch focus is short-tap via attachTermTouch; mouse still focuses on click.
        if (event.pointerType === "touch") return;
        termRef.current?.focus();
      }}
    />
  );
}

function AgentTermPane({
  id,
  active,
  command,
}: {
  id: string;
  active: boolean;
  command: string | null;
}) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-0 flex-1 flex-col px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <p className="mb-2 truncate text-[11px] text-muted-foreground">
        {command === "agent shell" ? t("term.agentHint") : command}
      </p>
      <TermPane id={id} active={active} readOnly />
    </div>
  );
}

function UserTermPane({ id, active }: { id: string; active: boolean }) {
  const [mods, setMods] = useState<TermMods>(EMPTY_TERM_MODS);
  const modsRef = useRef(mods);
  const injectRef = useRef<((data: string) => void) | null>(null);
  const clipboardRef = useRef<TermClipboardApi | null>(null);
  const syncMods = (next: TermMods) => {
    modsRef.current = next;
    setMods(next);
  };
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col px-3 pt-3">
        <TermPane
          id={id}
          active={active}
          modsRef={modsRef}
          onModsChange={syncMods}
          injectRef={injectRef}
          clipboardRef={clipboardRef}
        />
      </div>
      {active ? (
        <TerminalKeyBar
          mods={mods}
          onModsChange={syncMods}
          onSend={(data) => injectRef.current?.(data)}
          onCopy={() => void clipboardRef.current?.copy()}
          onPaste={() => void clipboardRef.current?.paste()}
          onPastePrime={() => clipboardRef.current?.primePaste()}
          onKeyboard={() => clipboardRef.current?.focus()}
        />
      ) : null}
    </>
  );
}

export function TerminalScreen({ visible = true }: { visible?: boolean }) {
  const { t } = useI18n();
  const [tabs, setTabs] = useState<TermTab[]>([]);
  const [active, setActive] = useState("");
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const activeRef = useRef(active);
  activeRef.current = active;
  const [hydrated, setHydrated] = useState(false);
  const labelsRef = useRef<Map<string, string>>(new Map());
  const pendingIds = useRef(new Set<string>());
  const closingIds = useRef(new Set<string>());

  const ordered = useMemo(() => {
    const shell = tabs.filter((tab) => tab.command === "agent shell");
    const rest = tabs.filter((tab) => tab.command !== "agent shell");
    const users = rest.filter((tab) => tab.kind === "user");
    const agents = rest.filter((tab) => tab.kind === "agent");
    return [...shell, ...users, ...agents];
  }, [tabs]);

  function syncFromServer(terminals: TermMeta[]) {
    const labels = labelsRef.current;
    const visible = terminals.filter((item) => !closingIds.current.has(item.id));
    for (const id of [...labels.keys()]) {
      if (!visible.some((item) => item.id === id) && !pendingIds.current.has(id)) labels.delete(id);
    }
    const known = new Map(visible.map((item) => [item.id, item]));
    for (const id of pendingIds.current) {
      if (known.has(id)) pendingIds.current.delete(id);
    }
    const merged: TermMeta[] = [
      ...visible,
      ...[...pendingIds.current]
        .filter((id) => !known.has(id))
        .map((id) => ({
          id,
          kind: "user" as const,
          title: "shell",
          command: null,
          running: true,
        })),
    ];
    const next: TermTab[] = merged.map((item) => {
      let label = labels.get(item.id);
      if (!label) {
        label =
          item.kind === "user"
            ? nextUserLabel(labels, merged)
            : item.title.replace(/^Cursor ·\s*/i, "").slice(0, 28) || "Cursor";
        labels.set(item.id, label);
      }
      return { ...item, label };
    });
    setTabs(next);
    setActive((selected) => {
      if (selected && merged.some((item) => item.id === selected)) return selected;
      const prefer =
        merged.find((item) => item.kind === "user" && item.running) ??
        merged.find((item) => item.command === "agent shell") ??
        merged.at(-1);
      return prefer?.id ?? "";
    });
  }

  async function add() {
    const response = await fetch("/api/pty", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "open", rows: 24, cols: 80 }),
    });
    const body = (await response.json()) as { id?: string; error?: string };
    if (!response.ok || !body.id) {
      toast.error(body.error || t("term.openFail"));
      return;
    }
    const id = body.id;
    pendingIds.current.add(id);
    const label = nextUserLabel(labelsRef.current, [
      ...tabs,
      { id, kind: "user", title: "shell", command: null, running: true },
    ]);
    labelsRef.current.set(id, label);
    setTabs((current) => {
      if (current.some((tab) => tab.id === id)) return current;
      return [
        ...current,
        { id, kind: "user", title: "shell", command: null, running: true, label },
      ];
    });
    setActive(id);
  }

  function close(id: string) {
    pendingIds.current.delete(id);
    closingIds.current.add(id);
    labelsRef.current.delete(id);
    setTabs((current) => {
      const next = current.filter((tab) => tab.id !== id);
      setActive((selected) => {
        if (selected !== id) return selected;
        return next.at(-1)?.id ?? "";
      });
      return next;
    });
    void fetch("/api/pty", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "close", id }),
    })
      .then(async (response) => {
        if (!response.ok) {
          const body = (await response.json()) as { error?: string };
          throw new Error(body.error || t("term.closeFail"));
        }
        closingIds.current.delete(id);
      })
      .catch((error) => {
        closingIds.current.delete(id);
        toast.error(error instanceof Error ? error.message : t("term.closeFail"));
      });
  }

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/pty", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ensure-shell" }),
    })
      .then(async (response) => {
        const body = (await response.json()) as { terminals?: TermMeta[] };
        if (cancelled || !Array.isArray(body.terminals)) return;
        syncFromServer(body.terminals);
        setHydrated(true);
      })
      .catch(() => {
        if (!cancelled) setHydrated(true);
      });
    const source = new EventSource("/api/pty?watch=1");
    source.onmessage = (event) => {
      try {
        const body = JSON.parse(event.data) as { terminals?: TermMeta[] };
        if (Array.isArray(body.terminals)) {
          syncFromServer(body.terminals);
          setHydrated(true);
        }
      } catch {
        return;
      }
    };
    return () => {
      cancelled = true;
      source.close();
    };
  }, []);

  useEffect(() => {
    return registerAppBackHandler(() => {
      if (!visibleRef.current) return false;
      const id = activeRef.current;
      if (!id) return false;
      close(id);
      return true;
    });
  }, []);

  return (
    <div data-terminal className="terminal-screen flex min-h-0 flex-1 flex-col bg-background">
      <div data-h-scroll className="relative z-20 flex min-w-0 items-center gap-1 overflow-x-auto overscroll-x-contain touch-pan-x border-b border-border px-2 py-1.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {ordered.map((tab) => (
          <div
            key={tab.id}
            className={`flex h-8 shrink-0 items-center rounded-lg ${
              tab.id === active ? "bg-muted text-foreground" : "text-muted-foreground"
            }`}
          >
            <Button
              type="button"
              variant="ghost"
              onClick={() => setActive(tab.id)}
              className="h-8 max-w-40 truncate rounded-lg px-2.5 text-xs"
              title={tab.command || tab.title}
            >
              {tab.kind === "agent" ? (tab.command === "agent shell" ? "agent shell" : "cursor") : tab.title}
              {tab.kind === "agent" && tab.running ? " ●" : ""}
            </Button>
            {tab.command === "agent shell" ? null : (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="mr-0.5"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  close(tab.id);
                }}
              >
                <XIcon />
                <span className="sr-only">{t("term.close", { title: tab.title })}</span>
              </Button>
            )}
          </div>
        ))}
        <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg" onClick={() => void add()}>
          <PlusIcon />
          <span className="sr-only">{t("term.new")}</span>
        </Button>
      </div>
      <div className="relative z-0 flex min-h-0 flex-1 flex-col bg-background">
        {!hydrated ? (
          <div className="flex min-h-0 flex-1 items-center justify-center py-16">
            <Spinner />
          </div>
        ) : null}
        {hydrated && ordered.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-4 py-8">
            <p className="text-center text-xs text-muted-foreground">{t("term.empty")}</p>
            <Button type="button" variant="secondary" size="sm" onClick={() => void add()}>
              <PlusIcon />
              {t("term.openUser")}
            </Button>
          </div>
        ) : null}
        {ordered.map((tab) => (
          <div
            key={tab.id}
            className={
              tab.id === active
                ? "flex h-full min-h-0 flex-col overflow-hidden bg-background"
                : "hidden"
            }
          >
            {tab.kind === "agent" ? (
              <AgentTermPane
                id={tab.id}
                active={visible && tab.id === active}
                command={tab.command}
              />
            ) : (
              <UserTermPane id={tab.id} active={visible && tab.id === active} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
