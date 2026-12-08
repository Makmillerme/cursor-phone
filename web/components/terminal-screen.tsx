"use client";

import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { PlusIcon, XIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";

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

function TermPane({ id, active, readOnly }: { id: string; active: boolean; readOnly?: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const styles = getComputedStyle(document.documentElement);
    const background = styles.getPropertyValue("--background").trim() || "oklch(0.145 0 0)";
    const foreground = styles.getPropertyValue("--foreground").trim() || "oklch(0.985 0 0)";
    const muted = styles.getPropertyValue("--muted").trim() || "oklch(0.269 0 0)";
    const terminal = new Terminal({
      cursorBlink: !readOnly,
      disableStdin: Boolean(readOnly),
      fontFamily: "var(--font-jetbrains), ui-monospace, monospace",
      fontSize: 14,
      lineHeight: 1.2,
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
    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (width < 8 || height < 8) return;
      if (width !== lastHostW || height !== lastHostH) {
        lastHostW = width;
        lastHostH = height;
        fit.fit();
      }
      if (atBottom()) terminal.scrollToBottom();
      if (readOnly) return;
      const rows = terminal.rows;
      const cols = terminal.cols;
      if (rows === lastRows && cols === lastCols) return;
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (rows === lastRows && cols === lastCols) return;
        lastRows = rows;
        lastCols = cols;
        void fetch("/api/pty", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "resize",
            id,
            rows,
            cols,
          }),
        }).catch(() => undefined);
      }, 280);
    };
    resize();
    fitRef.current = resize;
    if (document.fonts) {
      void document.fonts.ready.then(() => {
        if (termRef.current === terminal) resize();
      });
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
    const subscription = readOnly
      ? null
      : terminal.onData((data) => {
          reveal();
          void fetch("/api/pty", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "input", id, data }),
          });
        });

    return () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      helper?.removeEventListener("focus", reveal);
      subscription?.dispose();
      source.close();
      observer.disconnect();
      terminal.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
  }, [id, readOnly]);

  useEffect(() => {
    if (!active) return;
    fitRef.current?.();
    if (!readOnly) termRef.current?.focus();
  }, [active, readOnly]);

  return <div ref={hostRef} className="min-h-0 w-full flex-1 overflow-hidden overscroll-none" />;
}

export function TerminalScreen() {
  const { t } = useI18n();
  const [tabs, setTabs] = useState<TermTab[]>([]);
  const [active, setActive] = useState("");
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
      body: JSON.stringify({ action: "open", rows: 24, cols: 40 }),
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
    const source = new EventSource("/api/pty?watch=1");
    source.onmessage = (event) => {
      try {
        const body = JSON.parse(event.data) as { terminals?: TermMeta[] };
        if (Array.isArray(body.terminals)) syncFromServer(body.terminals);
      } catch {
        return;
      }
    };
    return () => source.close();
  }, []);

  return (
    <div data-terminal className="terminal-screen flex min-h-0 flex-1 flex-col bg-background">
      <div className="relative z-20 flex items-center gap-1 overflow-x-auto border-b border-border px-2 py-1.5">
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
              className="h-8 max-w-40 truncate rounded-lg px-2.5 font-mono text-xs"
              title={tab.command || tab.title}
            >
              {tab.kind === "agent" ? (tab.command === "agent shell" ? "agent shell" : "cursor") : tab.title}
              {tab.kind === "agent" && tab.running ? " ●" : ""}
            </Button>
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
          </div>
        ))}
        <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg" onClick={() => void add()}>
          <PlusIcon />
          <span className="sr-only">{t("term.new")}</span>
        </Button>
      </div>
      <div className="relative z-0 min-h-0 flex-1 bg-background">
        {ordered.length === 0 ? (
          <p className="px-4 py-8 text-center font-mono text-xs text-muted-foreground">{t("term.empty")}</p>
        ) : null}
        {ordered.map((tab) => (
          <div
            key={tab.id}
            className={
              tab.id === active
                ? "flex h-full min-h-0 flex-col overflow-hidden bg-background px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
                : "hidden"
            }
          >
            {tab.kind === "agent" && tab.command ? (
              <p className="mb-2 truncate font-mono text-[11px] text-muted-foreground">{tab.command}</p>
            ) : null}
            <TermPane id={tab.id} active={tab.id === active} readOnly={tab.kind === "agent"} />
          </div>
        ))}
      </div>
    </div>
  );
}
