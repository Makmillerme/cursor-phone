"use client";

import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  AppWindowIcon,
  DownloadIcon,
  FolderIcon,
  FolderKanbanIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  PencilIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

type BrowseItem = {
  name: string;
  kind: "dir";
  absolute: string;
  available?: boolean;
  mountId?: "project" | "download" | "cursormobile";
  editable?: boolean;
};

type Crumb = { label: string; path: string };

type BrowseState = {
  path: string;
  absolute: string;
  parent: string | null;
  name: string;
  atVirtualRoot?: boolean;
  crumbs?: Crumb[];
  items: BrowseItem[];
};

type EditorState =
  | { op: "create-dir"; value: string }
  | { op: "rename"; path: string; value: string };

function iconForItem(item: BrowseItem, atRoot: boolean) {
  if (atRoot && item.mountId === "download") return DownloadIcon;
  if (atRoot && item.mountId === "project") return FolderKanbanIcon;
  if (atRoot && item.mountId === "cursormobile") return AppWindowIcon;
  return FolderIcon;
}

export function WorkspaceGate({
  onReady,
  onBack,
}: {
  onReady: (workspace: string) => void;
  onBack?: () => void;
}) {
  const { t } = useI18n();
  const [directory, setDirectory] = useState<BrowseState | null>(null);
  const [busy, setBusy] = useState(false);
  const [bootLoading, setBootLoading] = useState(true);
  const [navPending, setNavPending] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [mutating, setMutating] = useState(false);
  const requestId = useRef(0);
  const directoryRef = useRef<BrowseState | null>(null);
  const editorInputRef = useRef<HTMLInputElement | null>(null);

  const applyDirectory = useCallback((next: BrowseState) => {
    directoryRef.current = next;
    setDirectory(next);
  }, []);

  const load = useCallback(
    (target = "") => {
      const id = ++requestId.current;
      setNavPending(true);
      setEditor(null);
      void (async () => {
        try {
          const query = `?path=${encodeURIComponent(target)}`;
          const response = await fetch(`/api/workspace/browse${query}`, { cache: "no-store" });
          const body = (await response.json()) as BrowseState & { error?: string };
          if (!response.ok) throw new Error(body.error || t("files.openFail"));
          if (id !== requestId.current) return;
          applyDirectory({
            ...body,
            crumbs: body.crumbs ?? [{ label: "/", path: "" }],
            parent: body.parent ?? null,
          });
        } catch (error) {
          if (id !== requestId.current) return;
          toast.error(error instanceof Error ? error.message : t("files.openFail"));
        } finally {
          if (id === requestId.current) {
            setNavPending(false);
            setBootLoading(false);
          }
        }
      })();
    },
    [applyDirectory, t],
  );

  useEffect(() => {
    load("");
  }, [load]);

  useEffect(() => {
    if (!editor) return;
    const timer = window.setTimeout(() => editorInputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [editor]);

  async function confirm() {
    const current = directoryRef.current;
    if (!current || current.atVirtualRoot || !current.absolute) {
      toast.error(t("gate.chooseDir"));
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/workspace", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ path: current.absolute }),
      });
      const body = (await response.json()) as { workspace?: string; error?: string };
      if (!response.ok || !body.workspace) throw new Error(body.error || t("gate.dirFail"));
      onReady(body.workspace);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("gate.dirFail"));
    } finally {
      setBusy(false);
    }
  }

  async function submitEditor() {
    const current = directoryRef.current;
    if (!editor || !current?.absolute || current.atVirtualRoot) return;
    const value = editor.value.trim();
    if (!value) {
      toast.error(t("gate.createNeedName"));
      return;
    }
    setMutating(true);
    try {
      const response = await fetch("/api/workspace/browse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body:
          editor.op === "create-dir"
            ? JSON.stringify({ op: "create-dir", path: current.absolute, name: value })
            : JSON.stringify({ op: "rename", path: editor.path, name: value }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error || t("gate.createFail"));
      setEditor(null);
      load(current.absolute);
      toast.success(editor.op === "create-dir" ? t("gate.createdDir") : t("gate.renamedDir"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("gate.createFail"));
    } finally {
      setMutating(false);
    }
  }

  async function deleteFolder(item: BrowseItem) {
    const current = directoryRef.current;
    if (!current?.absolute || current.atVirtualRoot) return;
    if (!window.confirm(t("gate.deleteConfirm").replace("{name}", item.name))) return;
    setMutating(true);
    try {
      const response = await fetch("/api/workspace/browse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ op: "delete", path: item.absolute }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error || t("gate.deleteFail"));
      if (editor?.op === "rename" && editor.path === item.absolute) setEditor(null);
      load(current.absolute);
      toast.success(t("gate.deletedDir"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("gate.deleteFail"));
    } finally {
      setMutating(false);
    }
  }

  const atRoot = Boolean(directory?.atVirtualRoot) || !directory?.absolute;
  const crumbs = directory?.crumbs ?? [{ label: "/", path: "" }];
  const canGoUp = !atRoot;
  const selectedPath = atRoot ? "" : directory?.absolute || "";
  const canConfirm = Boolean(selectedPath) && !busy;
  const canCreate = !atRoot && Boolean(directory?.absolute) && !navPending && !mutating;

  function goUp() {
    if (!directory) return;
    if (directory.parent === "" || directory.parent === null) {
      load("");
      return;
    }
    load(directory.parent);
  }

  return (
    <div className="mx-auto flex w-full max-w-lg min-h-0 flex-1 flex-col overflow-hidden bg-background">
      <header className="relative shrink-0 border-b px-3 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="relative flex h-9 items-center">
          {onBack ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="absolute left-0 z-10 h-9 shrink-0 gap-1 px-2"
              onClick={onBack}
            >
              <ChevronLeftIcon className="size-4" />
              {t("launcher.back")}
            </Button>
          ) : null}
          <h1 className="w-full truncate text-center text-base font-semibold leading-tight">
            {t("gate.pickTitle")}
          </h1>
        </div>
      </header>

      <div className="flex shrink-0 items-center gap-1 border-b px-2 py-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9 shrink-0"
          disabled={!canGoUp || navPending}
          onClick={goUp}
          aria-label={t("files.back")}
        >
          <ChevronLeftIcon className="size-4" />
        </Button>
        <div className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <nav aria-label="breadcrumb" className="flex w-max max-w-none items-center gap-0.5 pr-1">
            {crumbs.map((crumb, index) => {
              const last = index === crumbs.length - 1;
              return (
                <div key={`${crumb.path}-${index}`} className="flex items-center gap-0.5">
                  {index > 0 ? (
                    <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground/70" />
                  ) : null}
                  <button
                    type="button"
                    disabled={last || navPending}
                    onClick={() => load(crumb.path)}
                    className={cn(
                      "max-w-[40vw] truncate rounded-md px-1.5 py-1 text-xs transition-colors",
                      last
                        ? "font-semibold text-foreground"
                        : "text-muted-foreground active:bg-muted hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {crumb.label}
                  </button>
                </div>
              );
            })}
          </nav>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9 shrink-0"
          disabled={!canCreate}
          onClick={() => setEditor({ op: "create-dir", value: "" })}
          aria-label={t("gate.newFolder")}
        >
          <FolderPlusIcon className="size-4" />
        </Button>
      </div>

      <div className="relative min-h-0 flex-1">
        {bootLoading && !directory ? (
          <div className="flex h-full items-center justify-center">
            <Spinner />
          </div>
        ) : (
          <ScrollArea className="h-full">
            <div
              className={cn(
                "flex flex-col gap-1.5 px-3 py-3 transition-opacity duration-150",
                navPending ? "pointer-events-none opacity-55" : "opacity-100",
              )}
            >
              {atRoot ? (
                <p className="mb-1 px-1 text-[11px] leading-relaxed text-muted-foreground">
                  {t("gate.rootsHint")}
                </p>
              ) : null}

              {editor?.op === "create-dir" ? (
                <form
                  className="box-border flex h-14 items-center gap-1 rounded-2xl border border-border bg-muted/45 px-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void submitEditor();
                  }}
                >
                  <span className="ml-1 flex size-10 shrink-0 items-center justify-center rounded-xl bg-background shadow-sm">
                    <FolderPlusIcon className="size-5 text-foreground/80" />
                  </span>
                  <Input
                    ref={editorInputRef}
                    value={editor.value}
                    onChange={(event) => setEditor({ ...editor, value: event.target.value })}
                    placeholder={t("files.folderName")}
                    className="h-8 min-w-0 flex-1 border-0 bg-transparent px-2 shadow-none focus-visible:ring-0"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    disabled={mutating}
                  />
                  <div className="flex shrink-0 items-center gap-0.5 pr-1">
                    <Button type="submit" size="icon" variant="ghost" className="size-8" disabled={mutating}>
                      {mutating ? <Spinner /> : <CheckIcon className="size-3.5" />}
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      disabled={mutating}
                      onClick={() => setEditor(null)}
                    >
                      <XIcon className="size-3.5" />
                    </Button>
                  </div>
                </form>
              ) : null}

              {(directory?.items ?? []).map((item) => {
                const Icon = iconForItem(item, atRoot);
                const disabled = item.available === false;
                const renaming = editor?.op === "rename" && editor.path === item.absolute;
                const showActions = !atRoot && item.editable !== false;

                if (renaming && editor?.op === "rename") {
                  return (
                    <form
                      key={item.absolute}
                      className="box-border flex h-14 items-center gap-1 rounded-2xl border border-border bg-muted/45 px-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void submitEditor();
                      }}
                    >
                      <span className="ml-1 flex size-10 shrink-0 items-center justify-center rounded-xl bg-background shadow-sm">
                        <FolderIcon className="size-5 text-foreground/80" />
                      </span>
                      <Input
                        ref={editorInputRef}
                        value={editor.value}
                        onChange={(event) => setEditor({ ...editor, value: event.target.value })}
                        placeholder={t("files.newName")}
                        className="h-8 min-w-0 flex-1 border-0 bg-transparent px-2 shadow-none focus-visible:ring-0"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        disabled={mutating}
                      />
                      <div className="flex shrink-0 items-center gap-0.5 pr-1">
                        <Button type="submit" size="icon" variant="ghost" className="size-8" disabled={mutating}>
                          {mutating ? <Spinner /> : <CheckIcon className="size-3.5" />}
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="size-8"
                          disabled={mutating}
                          onClick={() => setEditor(null)}
                        >
                          <XIcon className="size-3.5" />
                        </Button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={item.absolute}
                    className={cn(
                      "box-border flex h-14 items-center gap-1 rounded-2xl border border-transparent bg-muted/45 px-2",
                      disabled ? "opacity-50" : "hover:border-border/80 hover:bg-muted",
                    )}
                  >
                    <button
                      type="button"
                      disabled={disabled || navPending || mutating}
                      onClick={() => {
                        if (item.available === false) {
                          toast.error(t("gate.downloadMissing"));
                          return;
                        }
                        load(item.absolute);
                      }}
                      className="flex h-full min-w-0 flex-1 items-center gap-3 px-1 text-left active:scale-[0.99]"
                    >
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-background shadow-sm">
                        <Icon className="size-5 text-foreground/80" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium leading-5">{item.name}</span>
                        {atRoot ? (
                          <span className="block truncate text-[11px] leading-4 text-muted-foreground">
                            {item.mountId === "project"
                              ? t("gate.projectHint")
                              : item.mountId === "cursormobile"
                                ? t("gate.cursormobileHint")
                                : t("gate.downloadHint")}
                          </span>
                        ) : null}
                        {item.available === false ? (
                          <span className="block truncate text-[11px] leading-4 text-amber-600 dark:text-amber-400">
                            {t("gate.downloadMissing")}
                          </span>
                        ) : null}
                      </span>
                      {!showActions ? (
                        <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
                      ) : null}
                    </button>
                    {showActions ? (
                      <div className="flex shrink-0 items-center gap-0.5 pr-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          disabled={mutating || navPending}
                          onClick={() => setEditor({ op: "rename", path: item.absolute, value: item.name })}
                          aria-label={t("files.rename")}
                        >
                          <PencilIcon className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 text-destructive"
                          disabled={mutating || navPending}
                          onClick={() => void deleteFolder(item)}
                          aria-label={t("gate.deleteFolder")}
                        >
                          <Trash2Icon className="size-3.5" />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                );
              })}

              {directory && directory.items.length === 0 && editor?.op !== "create-dir" ? (
                <div className="flex flex-col items-center gap-2 px-4 py-16 text-center">
                  <FolderOpenIcon className="size-8 text-muted-foreground/50" />
                  <p className="text-xs text-muted-foreground">{t("gate.noSubfolders")}</p>
                  <p className="text-[11px] text-muted-foreground">{t("gate.emptyCanSelect")}</p>
                </div>
              ) : null}
            </div>
          </ScrollArea>
        )}
      </div>

      <div className="shrink-0 border-t px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button type="button" className="h-11 w-full" disabled={!canConfirm} onClick={() => void confirm()}>
          {busy ? <Spinner /> : t("gate.workHere")}
        </Button>
      </div>
    </div>
  );
}
