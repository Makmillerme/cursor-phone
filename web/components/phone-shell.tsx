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
import { TerminalScreen } from "@/components/terminal-screen";
import { ThreadSheet } from "@/components/thread-sheet";
import { WorkspaceGate } from "@/components/workspace-gate";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/components/i18n-provider";
import { openInBrowser } from "@/lib/browser-open";
import { installClientLog } from "@/lib/client-log";
import { isImagePath } from "@/lib/file-kinds";
import { prefetchSheets, resetSheetData } from "@/lib/sheet-data";
import { installStayInAppBack, registerAppBackHandler } from "@/lib/stay-in-app-back";

type Phase = "loading" | "launcher" | "pick" | "workspace";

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
  const insertIntoChat = useCallback(
    (filePath: string) => {
      insert(filePath);
      setTab("chat");
    },
    [insert],
  );
  const { t } = useI18n();
  const [tab, setTab] = useState("chat");
  const [sawTerminal, setSawTerminal] = useState(false);
  const [sawCode, setSawCode] = useState(false);
  const [editorPath, setEditorPath] = useState<string | null>(null);
  /** Bumps on every open so EditorScreen re-activates even if path is unchanged. */
  const [editorOpenRev, setEditorOpenRev] = useState(0);
  const [imagePath, setImagePath] = useState<string | null>(null);
  const revealBrowser = useCallback(() => setTab("browser"), []);

  function openWorkspaceFile(path: string, opts?: { reveal?: boolean }) {
    if (isImagePath(path)) {
      setImagePath(path);
      return;
    }
    setEditorPath(path);
    setEditorOpenRev((value) => value + 1);
    setSawCode(true);
    if (opts?.reveal === false) return;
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
      const detail = (event as CustomEvent<{ path?: string; reveal?: boolean }>).detail;
      const next = typeof detail?.path === "string" ? detail.path : "";
      if (!next) return;
      openWorkspaceFile(next, { reveal: detail?.reveal !== false });
    };
    window.addEventListener("cursor-mobile-open-file", onOpen as EventListener);
    return () => window.removeEventListener("cursor-mobile-open-file", onOpen as EventListener);
  }, []);

  useEffect(() => {
    // System Back never switches main tabs — only explicit TabsTrigger taps do.
    return registerAppBackHandler(() => {
      if (imagePath) {
        setImagePath(null);
        return true;
      }
      return false;
    });
  }, [imagePath]);

  useEffect(() => {
    // Block iOS/Android pinch-zoom gestures on the app shell.
    const preventZoom = (event: Event) => {
      event.preventDefault();
    };
    document.addEventListener("gesturestart", preventZoom, { passive: false });
    document.addEventListener("gesturechange", preventZoom, { passive: false });
    document.addEventListener("gestureend", preventZoom, { passive: false });

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js");
    }

    const shell = document.querySelector("[data-shell]");
    if (!(shell instanceof HTMLElement)) {
      return () => {
        document.removeEventListener("gesturestart", preventZoom);
        document.removeEventListener("gesturechange", preventZoom);
        document.removeEventListener("gestureend", preventZoom);
      };
    }

    const pinShell = () => {
      const viewport = window.visualViewport;
      const offsetTop = viewport?.offsetTop ?? 0;
      const offsetLeft = viewport?.offsetLeft ?? 0;
      // Prefer the visible visual viewport; never taller than the layout viewport.
      const vvHeight = viewport?.height ?? window.innerHeight;
      const height = Math.min(vvHeight, window.innerHeight);
      // Keep shell inside the visual viewport — Android drag/keyboard shifts offsetTop and
      // otherwise leaves a black gap under the toolbar / covers the composer.
      shell.style.top = `${Math.round(offsetTop)}px`;
      shell.style.height = `${Math.max(1, Math.round(height))}px`;
      shell.style.transform = `translateX(calc(-50% - ${Math.round(offsetLeft)}px))`;
      const overlap = Math.max(0, window.innerHeight - offsetTop - height);
      document.documentElement.style.setProperty("--kb-overlap", `${Math.round(overlap)}px`);
      if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
    };

    // Blur composer only when a sheet opens — never on every viewport resize (that closes the keyboard while typing).
    let pinTimer = 0;
    const schedulePin = () => {
      if (pinTimer) window.clearTimeout(pinTimer);
      pinTimer = window.setTimeout(() => {
        pinTimer = 0;
        pinShell();
      }, 50);
    };
    const onSheetOpenChange = (mutations: MutationRecord[]) => {
      let openedSheet = false;
      for (const mutation of mutations) {
        const el = mutation.target;
        if (!(el instanceof HTMLElement)) continue;
        if (el.getAttribute("data-slot") !== "sheet-content") continue;
        const open = el.hasAttribute("data-open") || el.getAttribute("data-state") === "open";
        if (!open) continue;
        openedSheet = true;
        // Composer mode/model/attach sheets keep the soft keyboard (draft stays focused).
        if (el.hasAttribute("data-composer-sheet")) continue;
        const active = document.activeElement;
        if (active instanceof HTMLElement && active.closest(".composer")) active.blur();
      }
      if (openedSheet) schedulePin();
    };

    const isScrollableTarget = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return false;
      // Sheets + terminal/editor/tabs own their gestures; do not block swipe / pan.
      if (
        target.closest(
          '[data-slot="sheet-content"], [data-terminal], [data-editor], [data-editor-tabs], [data-h-scroll]',
        )
      ) {
        return true;
      }
      let node: Element | null = target;
      while (node && node !== shell) {
        if (node instanceof HTMLElement) {
          const style = window.getComputedStyle(node);
          const oy = style.overflowY;
          const ox = style.overflowX;
          const canY =
            (oy === "auto" || oy === "scroll" || oy === "overlay") &&
            node.scrollHeight > node.clientHeight + 1;
          const canX =
            (ox === "auto" || ox === "scroll" || ox === "overlay") &&
            node.scrollWidth > node.clientWidth + 1;
          if (canY || canX) return true;
        }
        node = node.parentElement;
      }
      return false;
    };
    const onTouchMove = (event: TouchEvent) => {
      // Multi-touch = pinch/zoom; always cancel so the WebView cannot scale the shell.
      if (event.touches.length > 1) {
        event.preventDefault();
        return;
      }
      const target = event.target;
      // Empty composer chrome / safe-area under the input must never pan the page.
      if (target instanceof Element) {
        if (!shell.contains(target)) {
          event.preventDefault();
          pinShell();
          return;
        }
        const inComposer = target.closest(".composer");
        if (inComposer) {
          // Horizontal attachment strip / any data-h-scroll inside composer must pan.
          if (target.closest("[data-h-scroll]")) return;
          const field = target.closest("textarea, [contenteditable='true']");
          if (
            field instanceof HTMLElement &&
            field.scrollHeight > field.clientHeight + 1
          ) {
            return;
          }
          if (target instanceof HTMLElement) {
            let node: Element | null = target;
            while (node && node !== inComposer) {
              if (node instanceof HTMLElement) {
                const style = window.getComputedStyle(node);
                const ox = style.overflowX;
                if (
                  (ox === "auto" || ox === "scroll" || ox === "overlay") &&
                  node.scrollWidth > node.clientWidth + 1
                ) {
                  return;
                }
              }
              node = node.parentElement;
            }
          }
          event.preventDefault();
          pinShell();
          return;
        }
      }
      if (isScrollableTarget(target)) return;
      event.preventDefault();
      pinShell();
    };

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (!target.closest(".composer, [data-edit-composer]")) return;
      // Pin immediately so the bottom composer sits above the soft keyboard.
      pinShell();
      schedulePin();
      // Inline edit composer lives in the scroller — keep the field in view.
      window.requestAnimationFrame(() => {
        target.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
    };

    try {
      const vk = (navigator as Navigator & {
        virtualKeyboard?: { overlaysContent: boolean; addEventListener: (type: string, fn: () => void) => void; removeEventListener: (type: string, fn: () => void) => void };
      }).virtualKeyboard;
      if (vk) {
        vk.overlaysContent = false;
        vk.addEventListener("geometrychange", schedulePin);
      }
    } catch {
      /* VirtualKeyboard optional */
    }

    pinShell();
    window.visualViewport?.addEventListener("resize", schedulePin);
    window.visualViewport?.addEventListener("scroll", schedulePin);
    window.addEventListener("resize", schedulePin);
    window.addEventListener("scroll", schedulePin);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    const observer = new MutationObserver(onSheetOpenChange);
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-open", "data-state"] });
    return () => {
      if (pinTimer) window.clearTimeout(pinTimer);
      window.visualViewport?.removeEventListener("resize", schedulePin);
      window.visualViewport?.removeEventListener("scroll", schedulePin);
      window.removeEventListener("resize", schedulePin);
      window.removeEventListener("scroll", schedulePin);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("gesturestart", preventZoom);
      document.removeEventListener("gesturechange", preventZoom);
      document.removeEventListener("gestureend", preventZoom);
      try {
        const vk = (navigator as Navigator & {
          virtualKeyboard?: { removeEventListener: (type: string, fn: () => void) => void };
        }).virtualKeyboard;
        vk?.removeEventListener("geometrychange", schedulePin);
      } catch {
        /* ignore */
      }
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
                  ? "absolute inset-0 z-20 flex min-h-0 min-w-0 flex-col overflow-hidden bg-background"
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
                ? "absolute inset-0 z-20 flex min-h-0 min-w-0 flex-col overflow-x-hidden bg-background"
                : "hidden"
            }
          >
            <TabErrorBoundary name="browser" label={t("nav.browser")}>
              <BrowserScreen onReveal={revealBrowser} visible={tab === "browser"} />
            </TabErrorBoundary>
          </div>
          {sawCode ? (
            <div
              className={
                tab === "code"
                  ? "absolute inset-0 z-20 flex min-h-0 min-w-0 flex-col overflow-hidden bg-background"
                  : "hidden"
              }
            >
              <TabErrorBoundary name="code" label={t("nav.code")}>
                <EditorScreen path={editorPath} openRev={editorOpenRev} visible={tab === "code"} onInsert={insertIntoChat} />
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
  const [authTick, setAuthTick] = useState(0);
  const [signInRequest, setSignInRequest] = useState(0);
  const [autoNew, setAutoNew] = useState(false);

  function handleLoggedOut() {
    unlockPointer();
    setSettingsOpen(false);
    setWorkspaceKey(null);
    setAuthTick((value) => value + 1);
    setPhase("launcher");
  }

  useEffect(() => {
    installClientLog();
  }, []);

  useEffect(() => installStayInAppBack(), []);

  useEffect(() => {
    return registerAppBackHandler(() => {
      if (settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      if (phase === "pick") {
        setPhase("launcher");
        return true;
      }
      if (phase === "workspace") {
        unlockPointer();
        resetSheetData();
        setWorkspaceKey(null);
        setPhase("pick");
        return true;
      }
      return false;
    });
  }, [phase, settingsOpen]);

  async function boot() {
    const [setupRes, workspaceRes] = await Promise.all([
      fetch("/api/setup", { cache: "no-store" }),
      fetch("/api/workspace", { cache: "no-store" }),
    ]);
    const setup = (await setupRes.json()) as { ready?: boolean };
    void prefetchSheets();
    const workspace = (await workspaceRes.json()) as {
      target?: { kind: string } | null;
      label?: string | null;
      workspace?: string | null;
    };
    // Always land on launcher when no workspace; setup (CLI/login) lives on that home screen.
    if (setup.ready && workspace.target) {
      setWorkspaceKey(workspace.workspace || workspace.label || "workspace");
      setPhase("workspace");
      return;
    }
    setWorkspaceKey(null);
    setPhase("launcher");
  }

  useEffect(() => {
    void boot().catch(() => setPhase("launcher"));
  }, []);

  if (phase === "loading") {
    return (
      <div data-shell className="mx-auto flex w-full max-w-lg min-h-0 flex-col items-center justify-center overflow-hidden bg-background">
        <Spinner />
      </div>
    );
  }

  if (phase === "launcher") {
    return (
      <div data-shell className="mx-auto flex w-full max-w-lg min-h-0 flex-col overflow-hidden bg-background">
        <ProjectLauncher
          key={authTick}
          signInRequest={signInRequest}
          onReady={(label) => {
            void prefetchSheets();
            setWorkspaceKey(label);
            setAutoNew(true);
            setPhase("workspace");
          }}
          onBrowseLocal={() => setPhase("pick")}
          onOpenSettings={() => setSettingsOpen(true)}
        />
        <SettingsSheet
          open={settingsOpen}
          onOpenChange={(next) => {
            setSettingsOpen(next);
            if (!next) unlockPointer();
          }}
          showTrigger={false}
          onLoggedOut={handleLoggedOut}
          onSignIn={() => {
            setSettingsOpen(false);
            unlockPointer();
            setSignInRequest((value) => value + 1);
          }}
        />
      </div>
    );
  }

  if (phase === "pick") {
    return (
      <div data-shell className="mx-auto flex w-full max-w-lg min-h-0 flex-col overflow-hidden bg-background">
        <WorkspaceGate
          onBack={() => setPhase("launcher")}
          onReady={(workspace) => {
            void prefetchSheets();
            setWorkspaceKey(workspace);
            setAutoNew(true);
            setPhase("workspace");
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
          setPhase("pick");
        }}
        onLoggedOut={handleLoggedOut}
      />
    </ChatProvider>
  );
}
