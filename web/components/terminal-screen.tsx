"use client";

import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { PlusIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

import "@xterm/xterm/css/xterm.css";

type TermTab = { id: string; label: string };

function TermPane({ id, active }: { id: string; active: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const terminal = new Terminal({
      cursorBlink: true,
      fontFamily: "var(--font-jetbrains), ui-monospace, monospace",
      fontSize: 14,
      lineHeight: 1.2,
      theme: {
        background: "#000000",
        foreground: "#edecec",
        cursor: "#edecec",
        selectionBackground: "#edecec33",
      },
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(host);
    fit.fit();
    termRef.current = terminal;
    const helper = host.querySelector("textarea");
    const reveal = () => {
      if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
    };
    helper?.addEventListener("focus", reveal);

    const resize = () => {
      fit.fit();
      terminal.scrollToBottom();
      void fetch("/api/pty", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "resize",
          id,
          rows: terminal.rows,
          cols: terminal.cols,
        }),
      });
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
      if (body.text) terminal.write(body.text, () => terminal.scrollToBottom());
    };
    const subscription = terminal.onData((data) => {
      reveal();
      void fetch("/api/pty", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "input", id, data }),
      });
    });

    return () => {
      helper?.removeEventListener("focus", reveal);
      subscription.dispose();
      source.close();
      observer.disconnect();
      terminal.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
  }, [id]);

  useEffect(() => {
    if (!active) return;
    fitRef.current?.();
    termRef.current?.focus();
  }, [active]);

  return <div ref={hostRef} className="min-h-0 w-full flex-1" />;
}

export function TerminalScreen() {
  const [tabs, setTabs] = useState<TermTab[]>([]);
  const [active, setActive] = useState("");
  const sequence = useRef(1);
  const opened = useRef(false);

  async function add() {
    const response = await fetch("/api/pty", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "open", rows: 24, cols: 40 }),
    });
    const body = (await response.json()) as { id?: string; error?: string };
    if (!response.ok || !body.id) {
      toast.error(body.error || "Не вдалося відкрити термінал");
      return;
    }
    const label = String(sequence.current);
    sequence.current += 1;
    setTabs((current) => [...current, { id: body.id!, label }]);
    setActive(body.id);
  }

  async function close(id: string) {
    await fetch("/api/pty", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "close", id }),
    });
    setTabs((current) => {
      const next = current.filter((tab) => tab.id !== id);
      setActive((selected) => (selected === id ? (next.at(-1)?.id ?? "") : selected));
      return next;
    });
  }

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    void add();
  }, []);

  return (
    <div data-terminal className="terminal-screen flex min-h-0 flex-1 flex-col bg-black">
      <div className="flex items-center gap-1 overflow-x-auto border-b border-white/10 px-2 py-1.5">
        {tabs.map((tab) => (
          <div
            key={tab.id}
            className={`flex h-8 shrink-0 items-center rounded-lg ${
              tab.id === active ? "bg-muted text-foreground" : "text-muted-foreground"
            }`}
          >
            <button
              type="button"
              onClick={() => setActive(tab.id)}
              className="px-2.5 font-mono text-xs"
            >
              Термінал {tab.label}
            </button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="mr-0.5"
              onClick={() => void close(tab.id)}
            >
              <XIcon />
              <span className="sr-only">Закрити термінал {tab.label}</span>
            </Button>
          </div>
        ))}
        <Button variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg" onClick={() => void add()}>
          <PlusIcon />
          <span className="sr-only">Новий термінал</span>
        </Button>
      </div>
      <div className="min-h-0 flex-1 bg-black">
        {tabs.map((tab) => (
          <div
            key={tab.id}
            className={
              tab.id === active
                ? "flex h-full min-h-0 flex-col overflow-hidden bg-black px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
                : "hidden"
            }
          >
            <TermPane id={tab.id} active={tab.id === active} />
          </div>
        ))}
      </div>
    </div>
  );
}
