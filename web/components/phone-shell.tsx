"use client";

import { FileCodeIcon, GlobeIcon, MessageSquareIcon, TerminalIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { BrowserScreen } from "@/components/browser-screen";
import { ChatProvider, useChatModel } from "@/components/chat-model";
import { ChatScreen } from "@/components/chat-screen";
import { EditorScreen } from "@/components/editor-screen";
import { TabErrorBoundary } from "@/components/error-boundary";
import { FileSheet } from "@/components/file-sheet";
import { ImagePreviewDialog } from "@/components/image-preview-dialog";
import { ProjectLauncher } from "@/components/project-launcher";
import { SettingsSheet } from "@/components/settings-sheet";
import { SetupWizard } from "@/components/setup-wizard";
import { TerminalScreen } from "@/components/terminal-screen";
import { ThreadSheet } from "@/components/thread-sheet";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/components/i18n-provider";
import { openInBrowser } from "@/lib/browser-open";
import { installClientLog } from "@/lib/client-log";
import { isImagePath } from "@/lib/file-kinds";
import { prefetchSheets, resetSheetData } from "@/lib/sheet-data";

type Phase = "loading" | "setup" | "launcher" | "workspace";

function unlockPointer() {
  document.body.style.removeProperty("pointer-events");
}

function Shell({
  onLeaveWorkspace,
  onLoggedOut,
}: {
  onLeaveWorkspace: () => void;
  onLoggedOut: () => void;
}) {
  const { insert } = useChatModel();
  const { t } = useI18n();
  const [tab, setTab] = useState("chat");
  const [sawTerminal, setSawTerminal] = useState(false);
  const [sawCode, setSawCode] = useState(false);
  const [editorPath, setEditorPath] = useState<string | null>(null);
  const [imagePath, setImagePath] = useState<string | null>(null);
  const revealBrowser = useCallback(() => setTab("browser"), []);

  function openWorkspaceFile(path: string) {
    if (isImagePath(path)) {
      setImagePath(path);
      return;
    }
    setEditorPath(path);
    setSawCode(true);
    setTab("code");
  }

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
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ path?: string }>).detail;
      const next = typeof detail?.path === "string" ? detail.path : "";
      if (!next) return;
      openWorkspaceFile(next);
    };
    window.addEventListener("cursor-mobile-open-file", onOpen as EventListener);
    return () => window.removeEventListener("cursor-mobile-open-file", onOpen as EventListener);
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
      <Tabs
        value={tab}
        onValueChange={(value) => {
          setTab(value);
          if (value === "terminal") setSawTerminal(true);
          if (value === "code") setSawCode(true);
        }}
        className="min-h-0 flex-1 gap-0"
      >
        <div className="flex items-center gap-2 border-b px-2 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <ThreadSheet onLoggedOut={onLoggedOut} />
          <TabsList className="grid h-10 min-w-0 flex-1 grid-cols-4">
            <TabsTrigger value="chat" className="px-0">
              <MessageSquareIcon className="size-4" />
              <span className="sr-only">{t("nav.chat")}</span>
            </TabsTrigger>
            <TabsTrigger value="terminal" className="px-0">
              <TerminalIcon className="size-4" />
              <span className="sr-only">{t("nav.terminal")}</span>
            </TabsTrigger>
            <TabsTrigger value="browser" className="px-0">
              <GlobeIcon className="size-4" />
              <span className="sr-only">{t("nav.browser")}</span>
            </TabsTrigger>
            <TabsTrigger value="code" className="px-0">
              <FileCodeIcon className="size-4" />
              <span className="sr-only">{t("nav.code")}</span>
            </TabsTrigger>
          </TabsList>
          <FileSheet onOpenFile={openWorkspaceFile} onLeaveWorkspace={onLeaveWorkspace} />
        </div>
        <div className="relative min-h-0 min-w-0 flex-1">
          <div
            className={`absolute inset-0 flex min-h-0 min-w-0 flex-col overflow-x-hidden ${
              tab === "chat" ? "z-10" : "z-0 invisible pointer-events-none"
            }`}
            aria-hidden={tab !== "chat"}
          >
            <TabErrorBoundary name="chat" label={t("nav.chat")}>
              <ChatScreen visible={tab === "chat"} />
            </TabErrorBoundary>
          </div>
          {sawTerminal ? (
            <div
              className={
                tab === "terminal"
                  ? "absolute inset-0 z-20 flex min-h-0 min-w-0 flex-col overflow-hidden"
                  : "hidden"
              }
            >
              <TabErrorBoundary name="terminal" label={t("nav.terminal")}>
                <TerminalScreen visible={tab === "terminal"} />
              </TabErrorBoundary>
            </div>
          ) : null}
          <div
            className={
              tab === "browser"
                ? "absolute inset-0 z-20 flex min-h-0 min-w-0 flex-col overflow-x-hidden"
                : "hidden"
            }
          >
            <TabErrorBoundary name="browser" label={t("nav.browser")}>
              <BrowserScreen onReveal={revealBrowser} />
            </TabErrorBoundary>
          </div>
          {sawCode ? (
            <div
              className={
                tab === "code"
                  ? "absolute inset-0 z-20 flex min-h-0 min-w-0 flex-col overflow-x-hidden"
                  : "hidden"
              }
            >
              <TabErrorBoundary name="code" label={t("nav.code")}>
                <EditorScreen path={editorPath} onInsert={insert} />
              </TabErrorBoundary>
            </div>
          ) : null}
        </div>
      </Tabs>
      <ImagePreviewDialog
        path={imagePath}
        open={Boolean(imagePath)}
        onOpenChange={(next) => {
          if (!next) setImagePath(null);
        }}
      />
    </div>
  );
}

export function PhoneShell() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [workspaceKey, setWorkspaceKey] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [autoNew, setAutoNew] = useState(false);

  useEffect(() => {
    installClientLog();
  }, []);

  async function boot() {
    const [setupRes, workspaceRes] = await Promise.all([
      fetch("/api/setup", { cache: "no-store" }),
      fetch("/api/workspace", { cache: "no-store" }),
    ]);
    const setup = (await setupRes.json()) as { ready?: boolean };
    if (!setup.ready) {
      setPhase("setup");
      setWorkspaceKey(null);
      return;
    }
    void prefetchSheets();
    const workspace = (await workspaceRes.json()) as {
      target?: { kind: string } | null;
      label?: string | null;
      workspace?: string | null;
    };
    if (workspace.target) {
      setWorkspaceKey(workspace.label || workspace.workspace || "workspace");
      setPhase("workspace");
      return;
    }
    setWorkspaceKey(null);
    setPhase("launcher");
  }

  useEffect(() => {
    void boot().catch(() => setPhase("setup"));
  }, []);

  if (phase === "loading") {
    return (
      <div data-shell className="mx-auto flex w-full max-w-lg min-h-0 flex-col items-center justify-center overflow-hidden bg-background">
        <Spinner />
      </div>
    );
  }

  if (phase === "setup") {
    return (
      <div data-shell className="mx-auto flex w-full max-w-lg min-h-0 flex-col overflow-hidden bg-background">
        <SetupWizard
          onReady={() => {
            void prefetchSheets();
            setPhase("launcher");
          }}
        />
      </div>
    );
  }

  if (phase === "launcher") {
    return (
      <div data-shell className="mx-auto flex w-full max-w-lg min-h-0 flex-col overflow-hidden bg-background">
        <ProjectLauncher
          onReady={(label) => {
            void prefetchSheets();
            setWorkspaceKey(label);
            setAutoNew(true);
            setPhase("workspace");
          }}
          onOpenSettings={() => setSettingsOpen(true)}
        />
        <SettingsSheet
          open={settingsOpen}
          onOpenChange={(next) => {
            setSettingsOpen(next);
            if (!next) unlockPointer();
          }}
          showTrigger={false}
          onLoggedOut={() => {
            unlockPointer();
            setWorkspaceKey(null);
            setPhase("setup");
          }}
        />
      </div>
    );
  }

  return (
    <ChatProvider key={workspaceKey || "workspace"} autoNew={autoNew}>
      <Shell
        onLeaveWorkspace={() => {
          unlockPointer();
          resetSheetData();
          setWorkspaceKey(null);
          setPhase("launcher");
        }}
        onLoggedOut={() => {
          unlockPointer();
          setWorkspaceKey(null);
          setPhase("setup");
        }}
      />
    </ChatProvider>
  );
}
