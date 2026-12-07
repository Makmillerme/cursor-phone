"use client";

import { useCallback, useEffect, useState } from "react";

import { BrowserScreen } from "@/components/browser-screen";
import { ChatProvider, useChatModel } from "@/components/chat-model";
import { ChatScreen } from "@/components/chat-screen";
import { FileSheet } from "@/components/file-sheet";
import { TerminalScreen } from "@/components/terminal-screen";
import { ThreadSheet } from "@/components/thread-sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { openInBrowser } from "@/lib/browser-open";

function Shell() {
  const { insert } = useChatModel();
  const [tab, setTab] = useState("chat");
  const revealBrowser = useCallback(() => setTab("browser"), []);

  useEffect(() => {
    const source = new EventSource("/api/browser");
    source.onmessage = (event) => {
      try {
        const body = JSON.parse(event.data) as { url?: string; reveal?: boolean };
        if (!body.url) return;
        openInBrowser(body.url, body.reveal !== false);
      } catch {
        return;
      }
    };
    return () => source.close();
  }, []);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js");
    }

    const shell = document.querySelector("[data-shell]");
    if (!(shell instanceof HTMLElement)) return;

    const pin = () => {
      const sheet = document.querySelector("[data-slot='sheet-content'][data-open]");
      if (sheet) {
        const active = document.activeElement;
        if (active instanceof HTMLElement && active.closest(".composer")) active.blur();
      }
      const viewport = window.visualViewport;
      const inner = window.innerHeight;
      const height = viewport ? viewport.height : inner;
      shell.style.top = "0px";
      shell.style.height = height > 0 && height < inner - 1 ? `${Math.round(height)}px` : "100%";
      if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
    };

    pin();
    window.visualViewport?.addEventListener("resize", pin);
    window.visualViewport?.addEventListener("scroll", pin);
    window.addEventListener("scroll", pin);
    window.addEventListener("focusin", pin);
    const observer = new MutationObserver(pin);
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-open"] });
    return () => {
      window.visualViewport?.removeEventListener("resize", pin);
      window.visualViewport?.removeEventListener("scroll", pin);
      window.removeEventListener("scroll", pin);
      window.removeEventListener("focusin", pin);
      observer.disconnect();
    };
  }, []);

  return (
    <div data-shell className="mx-auto flex w-full max-w-lg min-w-0 flex-col overflow-x-hidden bg-background">
      <Tabs value={tab} onValueChange={setTab} className="min-h-0 flex-1 gap-0">
        <div className="flex items-center gap-2 border-b px-2 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <ThreadSheet />
          <TabsList className="grid h-10 min-w-0 flex-1 grid-cols-3">
            <TabsTrigger value="chat" className="px-1 text-xs">
              Чат
            </TabsTrigger>
            <TabsTrigger value="terminal" className="px-1 text-xs">
              Термінал
            </TabsTrigger>
            <TabsTrigger value="browser" className="px-1 text-xs">
              Браузер
            </TabsTrigger>
          </TabsList>
          <FileSheet onInsert={insert} />
        </div>
        <div className={tab === "chat" ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden" : "hidden"}>
          <ChatScreen />
        </div>
        <div className={tab === "terminal" ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden" : "hidden"}>
          <TerminalScreen />
        </div>
        <div className={tab === "browser" ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden" : "hidden"}>
          <BrowserScreen onReveal={revealBrowser} />
        </div>
      </Tabs>
    </div>
  );
}

export function PhoneShell() {
  return (
    <ChatProvider>
      <Shell />
    </ChatProvider>
  );
}
