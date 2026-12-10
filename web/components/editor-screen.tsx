"use client";

import { undo, redo } from "@codemirror/commands";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import { EditorView } from "@codemirror/view";
import { vscodeDark } from "@uiw/codemirror-theme-vscode";
import CodeMirror, { type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { FileCodeIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { EditorFab } from "@/components/editor-fab";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  fileNameOf,
  readEditorSession,
  writeEditorSession,
  getEditorFabPos,
  setEditorFabPos,
  type EditorFabPos,
  type EditorSessionData,
} from "@/lib/editor-session";
import { isImagePath } from "@/lib/file-kinds";
import { registerAppBackHandler } from "@/lib/stay-in-app-back";
import { cn } from "@/lib/utils";

type BufferState = {
  value: string;
  saved: string;
  binary: boolean;
  truncated: boolean;
  error: string | null;
  loading: boolean;
  missing?: boolean;
};

function languageFor(path: string) {
  const name = path.split("/").pop()?.toLowerCase() ?? "";
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";
  if (ext === ".json") return json();
  if (ext === ".css" || ext === ".scss") return css();
  if (ext === ".html" || ext === ".htm") return html();
  if (ext === ".md" || ext === ".mdx") return markdown();
  if (ext === ".py") return python();
  if ([".ts", ".tsx", ".mts", ".cts"].includes(ext)) {
    return javascript({ jsx: true, typescript: true });
  }
  if ([".js", ".jsx", ".mjs", ".cjs"].includes(ext)) {
    return javascript({ jsx: true });
  }
  return null;
}

const wrap = EditorView.lineWrapping;

function blankBuffer(loading = false): BufferState {
  return {
    value: "",
    saved: "",
    binary: false,
    truncated: false,
    error: null,
    loading,
  };
}

export function EditorScreen({
  path,
  openRev = 0,
  visible = true,
  onInsert,
}: {
  path: string | null;
  /** Incremented by FileSheet/open so same path still activates the tab. */
  openRev?: number;
  visible?: boolean;
  onInsert: (filePath: string) => void;
}) {
  const { t } = useI18n();
  const openFail = t("editor.openFail");
  const missingLabel = t("editor.missing");

  const shellRef = useRef<HTMLDivElement>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const cmRef = useRef<ReactCodeMirrorRef>(null);
  const persistTimer = useRef<number | null>(null);
  const buffersRef = useRef<Record<string, BufferState>>({});

  const [workspace, setWorkspace] = useState("");
  const [paths, setPaths] = useState<string[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [buffers, setBuffers] = useState<Record<string, BufferState>>({});
  const [fab, setFab] = useState<EditorFabPos | null>(() => getEditorFabPos());
  const [reloadToken, setReloadToken] = useState(0);
  const [sessionReady, setSessionReady] = useState(false);
  const [loadedFor, setLoadedFor] = useState<Record<string, number>>({});
  const loadedForRef = useRef(loadedFor);
  loadedForRef.current = loadedFor;
  const activeRef = useRef(active);
  activeRef.current = active;
  const pathsRef = useRef(paths);
  pathsRef.current = paths;
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;

  buffersRef.current = buffers;

  const activeBuf = active ? buffers[active] : undefined;
  const dirty = Boolean(activeBuf && activeBuf.value !== activeBuf.saved);
  const blocked = Boolean(
    activeBuf && (activeBuf.binary || activeBuf.truncated || activeBuf.error || activeBuf.missing),
  );
  const canSaveAll = paths.some((item) => {
    const buf = buffers[item];
    return buf && !buf.binary && !buf.truncated && !buf.error && !buf.missing && buf.value !== buf.saved;
  });

  const extensions = useMemo(() => {
    const lang = active ? languageFor(active) : null;
    return lang ? [wrap, lang] : [wrap];
  }, [active]);

  const persist = useCallback((next: { paths?: string[]; active?: string | null }) => {
    const root = workspaceRef.current;
    if (!root) return;
    const session: EditorSessionData = {
      paths: next.paths ?? pathsRef.current,
      active: next.active !== undefined ? next.active : activeRef.current,
      updatedAt: Date.now(),
    };
    if (persistTimer.current) window.clearTimeout(persistTimer.current);
    persistTimer.current = window.setTimeout(() => {
      writeEditorSession(root, session);
    }, 200);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/workspace", { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json()) as { workspace?: string | null };
        if (cancelled) return;
        const root = typeof body.workspace === "string" ? body.workspace : "";
        setWorkspace(root);
        const session = readEditorSession(root);
        setPaths(session.paths);
        setActive(session.active);
        // Keep visit-scoped FAB pos across remounts (module + state).
        setFab(getEditorFabPos());
        setSessionReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setWorkspace("");
        setSessionReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onRestore = (event: Event) => {
      const restored = (event as CustomEvent<{ paths?: string[] }>).detail?.paths ?? [];
      if (restored.length === 0) return;
      setReloadToken((value) => value + 1);
      setLoadedFor({});
    };
    window.addEventListener("cursor-mobile-files-restored", onRestore as EventListener);
    return () => window.removeEventListener("cursor-mobile-files-restored", onRestore as EventListener);
  }, []);

  const openTab = useCallback((nextPath: string, activate = true) => {
    if (!nextPath || isImagePath(nextPath)) return;
    setPaths((prev) => {
      const list = prev.includes(nextPath) ? prev : [...prev, nextPath];
      const nextActive = activate ? nextPath : activeRef.current;
      if (activate) setActive(nextPath);
      persist({ paths: list, active: nextActive });
      return list;
    });
    setBuffers((prev) => {
      if (prev[nextPath]) return prev;
      return { ...prev, [nextPath]: blankBuffer(true) };
    });
  }, [persist]);

  // External opens only (FileSheet / chat). persist/openTab stay stable so switching
  // tabs does not recreate openTab and bounce active back to the shell path prop.
  useEffect(() => {
    if (!sessionReady || !path) return;
    openTab(path, true);
  }, [path, openRev, sessionReady, openTab]);

  useEffect(() => {
    if (!active) return;
    const already = loadedForRef.current[active];
    if (already !== undefined && already === reloadToken) {
      const buf = buffersRef.current[active];
      if (buf && !buf.loading) return;
    }

    let cancelled = false;
    const prior = buffersRef.current[active];
    const keepVisible = Boolean(prior && prior.value.length > 0 && !prior.loading);
    // First open: show loading overlay. Revisit/reload with content: keep CM painted (no blink).
    if (!keepVisible) {
      setBuffers((prev) => ({
        ...prev,
        [active]: {
          ...(prev[active] ?? blankBuffer(true)),
          loading: true,
          error: null,
          missing: false,
        },
      }));
    }

    void fetch(`/api/files?edit=1&path=${encodeURIComponent(active)}`)
      .then(async (response) => {
        const body = (await response.json()) as {
          text?: string;
          binary?: boolean;
          truncated?: boolean;
          error?: string;
        };
        if (cancelled) return;
        if (!response.ok) {
          const message = body.error || openFail;
          const missing = response.status === 404;
          setBuffers((prev) => ({
            ...prev,
            [active]: {
              value: prev[active]?.value ?? "",
              saved: prev[active]?.saved ?? "",
              binary: false,
              truncated: false,
              error: missing ? missingLabel : message,
              loading: false,
              missing,
            },
          }));
          if (!missing) toast.error(message);
          setLoadedFor((prev) => ({ ...prev, [active]: reloadToken }));
          return;
        }
        setBuffers((prev) => {
          const prior = prev[active];
          const disk = body.text ?? "";
          const keepDirty = Boolean(prior && prior.value !== prior.saved && already !== undefined);
          return {
            ...prev,
            [active]: {
              value: keepDirty ? prior!.value : disk,
              saved: disk,
              binary: Boolean(body.binary),
              truncated: Boolean(body.truncated),
              error: null,
              loading: false,
              missing: false,
            },
          };
        });
        setLoadedFor((prev) => ({ ...prev, [active]: reloadToken }));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : openFail;
        setBuffers((prev) => ({
          ...prev,
          [active]: {
            ...(prev[active] ?? blankBuffer()),
            loading: false,
            error: message,
          },
        }));
        toast.error(message);
        setLoadedFor((prev) => ({ ...prev, [active]: reloadToken }));
      });

    return () => {
      cancelled = true;
    };
  }, [active, missingLabel, openFail, reloadToken]);

  const savePath = useCallback(
    async (target: string) => {
      const buf = buffersRef.current[target];
      if (!buf || buf.binary || buf.truncated || buf.error || buf.missing) return false;
      if (buf.value === buf.saved) return true;
      try {
        const response = await fetch("/api/files", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ op: "write", path: target, content: buf.value }),
        });
        const body = (await response.json()) as { error?: string };
        if (!response.ok) throw new Error(body.error || t("editor.saveFail"));
        setBuffers((prev) => ({
          ...prev,
          [target]: { ...prev[target], saved: prev[target].value },
        }));
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t("editor.saveFail"));
        return false;
      }
    },
    [t],
  );

  const saveActive = useCallback(async () => {
    if (!active) return;
    const ok = await savePath(active);
    if (ok) toast.success(t("editor.saved"));
  }, [active, savePath, t]);

  const saveAll = useCallback(async () => {
    let ok = true;
    for (const item of paths) {
      const buf = buffersRef.current[item];
      if (!buf || buf.value === buf.saved) continue;
      const saved = await savePath(item);
      if (!saved) ok = false;
    }
    if (ok) toast.success(t("editor.saved"));
  }, [paths, savePath, t]);

  const closeTab = useCallback(
    (target: string) => {
      setPaths((prev) => {
        const list = prev.filter((item) => item !== target);
        const nextActive =
          active === target ? list[Math.max(0, prev.indexOf(target) - 1)] ?? list[0] ?? null : active;
        setActive(nextActive);
        persist({ paths: list, active: nextActive });
        return list;
      });
      setBuffers((prev) => {
        const next = { ...prev };
        delete next[target];
        return next;
      });
      setLoadedFor((prev) => {
        const next = { ...prev };
        delete next[target];
        return next;
      });
    },
    [active, persist],
  );

  const closeOthers = useCallback(() => {
    if (!active) return;
    setPaths([active]);
    setBuffers((prev) => ({ [active]: prev[active] ?? blankBuffer() }));
    setLoadedFor((prev) => ({ [active]: prev[active] ?? reloadToken }));
    persist({ paths: [active], active });
  }, [active, persist, reloadToken]);

  const closeAll = useCallback(() => {
    setPaths([]);
    setActive(null);
    setBuffers({});
    setLoadedFor({});
    persist({ paths: [], active: null });
  }, [persist]);

  const revertActive = useCallback(() => {
    if (!active) return;
    setBuffers((prev) => {
      const buf = prev[active];
      if (!buf) return prev;
      return { ...prev, [active]: { ...buf, value: buf.saved, error: null } };
    });
  }, [active]);

  const runHistory = useCallback((action: typeof undo) => {
    const view = cmRef.current?.view;
    if (!view) return;
    action(view);
  }, []);

  const copyPath = useCallback(async () => {
    if (!active) return;
    try {
      await navigator.clipboard.writeText(active);
      toast.success(t("editor.pathCopied"));
    } catch {
      toast.error(t("editor.saveFail"));
    }
  }, [active, t]);

  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  useEffect(() => {
    return registerAppBackHandler(() => {
      if (!visibleRef.current) return false;
      const current = activeRef.current;
      if (!current) return false;
      closeTab(current);
      return true;
    });
  }, [closeTab]);

  const onFabPosition = useCallback((next: EditorFabPos | null) => {
    setEditorFabPos(next);
    setFab(next);
  }, []);

  if (!sessionReady) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center bg-background">
        <Spinner />
      </div>
    );
  }

  if (paths.length === 0) {
    return (
      <div className="flex h-full min-h-0 flex-col items-center justify-center gap-2 bg-background px-6 text-center">
        <FileCodeIcon className="size-8 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">{t("editor.empty")}</p>
      </div>
    );
  }

  return (
    <div ref={shellRef} className="relative flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-background">
      <div data-editor-tabs data-h-scroll className="flex min-h-10 min-w-0 shrink-0 items-center gap-1 overflow-x-auto overscroll-x-contain touch-pan-x border-b px-1.5 py-1.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {paths.map((item) => {
          const buf = buffers[item];
          const isDirty = Boolean(buf && buf.value !== buf.saved);
          const selected = item === active;
          return (
            <div
              key={item}
              className={cn(
                "group flex h-8 max-w-[11rem] shrink-0 items-center gap-0.5 rounded-lg border px-1.5",
                selected
                  ? "border-border bg-muted text-foreground"
                  : "border-transparent bg-transparent text-muted-foreground",
              )}
            >
              <button
                type="button"
                className="min-w-0 flex-1 truncate px-1 text-left font-mono text-xs"
                onClick={() => {
                  setActive(item);
                  persist({ active: item });
                }}
              >
                {fileNameOf(item)}
                {isDirty ? " •" : ""}
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="size-5 opacity-70 group-hover:opacity-100"
                onClick={() => closeTab(item)}
              >
                <XIcon className="size-3" />
                <span className="sr-only">{t("editor.close")}</span>
              </Button>
            </div>
          );
        })}
      </div>

      <div ref={paneRef} className="relative min-h-0 flex-1 overflow-hidden">
        {blocked ? (
          <div className="flex h-full min-h-0 items-center justify-center px-6 text-center text-sm text-muted-foreground">
            {activeBuf?.error || (activeBuf?.binary ? t("editor.binary") : t("editor.tooBig"))}
          </div>
        ) : activeBuf && !activeBuf.loading ? (
          <div data-editor className="h-full min-h-0 overflow-hidden overscroll-contain">
            <CodeMirror
              key={active ?? "none"}
              ref={cmRef}
              value={activeBuf.value}
              height="100%"
              className="h-full"
              theme={vscodeDark}
              extensions={extensions}
              basicSetup={{
                foldGutter: false,
                dropCursor: false,
                autocompletion: false,
                history: true,
              }}
              onChange={(next) => {
                if (!active) return;
                setBuffers((prev) => ({
                  ...prev,
                  [active]: { ...(prev[active] ?? blankBuffer()), value: next, loading: false },
                }));
              }}
            />
          </div>
        ) : (
          <div className="flex h-full min-h-0 items-center justify-center bg-background">
            <Spinner />
          </div>
        )}

        <EditorFab
          containerRef={paneRef}
          position={fab}
          onPosition={onFabPosition}
          hasActive={Boolean(active)}
          hasOthers={paths.length > 1}
          canSave={dirty && !blocked && !activeBuf?.loading}
          canSaveAll={canSaveAll}
          canRevert={dirty && !blocked}
          onSave={() => void saveActive()}
          onSaveAll={() => void saveAll()}
          onInsert={() => {
            if (!active) return;
            onInsert(active);
          }}
          onUndo={() => runHistory(undo)}
          onRedo={() => runHistory(redo)}
          onClose={() => {
            if (active) closeTab(active);
          }}
          onCloseOthers={closeOthers}
          onCloseAll={closeAll}
          onRevert={revertActive}
          onCopyPath={() => void copyPath()}
        />
      </div>
    </div>
  );
}
