"use client";

import { cn } from "cn";
import {
  CheckIcon,
  ChevronRightIcon,
  CopyIcon,
  FileIcon,
  FolderIcon,
  FilePlusIcon,
  FolderPlusIcon,
  FolderTreeIcon,
  LogOutIcon,
  PencilIcon,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n-provider";
import { readExpandedFolders, writeExpandedFolders } from "@/lib/explorer-session";
import type { GitDecorKind, GitStatusMap } from "@/lib/git-status-types";
import {
  dropDir,
  loadDir,
  peekDir,
  refreshCachedDirs,
  resetSheetData,
  subscribeDir,
  type CachedDirectory,
} from "@/lib/sheet-data";
import type { MessageKey } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

type Item = { name: string; kind: "dir" | "file" };

function gitDecorClass(kind?: GitDecorKind) {
  switch (kind) {
    case "untracked":
    case "added":
      return "text-[#73c991]";
    case "modified":
    case "renamed":
      return "text-[#e2c08d]";
    case "deleted":
    case "conflict":
      return "text-[#f14c4c]";
    default:
      return undefined;
  }
}

type EditorState = {
  op: "create-file" | "create-dir" | "rename";
  path: string;
  value: string;
};

function NameForm({
  value,
  placeholder,
  onChange,
  onSubmit,
  onCancel,
  ok,
  cancel,
}: {
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
  ok: string;
  cancel: string;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <Input
        autoFocus
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
            return;
          }
          if (event.key === "Enter") {
            event.preventDefault();
            if (value.trim()) onSubmit();
          }
        }}
        className="h-7 min-w-0 flex-1 text-xs"
      />
      <Button type="button" size="icon" className="size-7 shrink-0" disabled={!value.trim()} onClick={onSubmit}>
        <CheckIcon className="size-3.5" />
        <span className="sr-only">{ok}</span>
      </Button>
      <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0" onClick={onCancel}>
        <XIcon className="size-3.5" />
        <span className="sr-only">{cancel}</span>
      </Button>
    </div>
  );
}

function joinPath(parent: string, name: string) {
  return parent ? `${parent}/${name}` : name;
}

function CreateRow({
  editor,
  depth,
  onChange,
  onSubmit,
  onCancel,
  t,
}: {
  editor: EditorState;
  depth: number;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
  t: (key: MessageKey) => string;
}) {
  return (
    <div
      className="flex items-center gap-1 py-0.5 pr-1"
      style={{ paddingLeft: `${8 + depth * 12}px` }}
    >
      {editor.op === "create-dir" ? (
        <FolderPlusIcon className="size-3.5 shrink-0 text-muted-foreground" />
      ) : (
        <FilePlusIcon className="size-3.5 shrink-0 text-muted-foreground" />
      )}
      <NameForm
        value={editor.value}
        placeholder={editor.op === "create-dir" ? t("files.folderName") : t("files.fileName")}
        onChange={onChange}
        onSubmit={onSubmit}
        onCancel={onCancel}
        ok={t("files.ok")}
        cancel={t("files.cancel")}
      />
    </div>
  );
}

function FileRow({
  path,
  name,
  depth,
  selected,
  editor,
  gitKind,
  onSelect,
  onOpen,
  onRename,
  onEditorChange,
  onEditorSubmit,
  onEditorCancel,
  renameLabel,
  ok,
  cancel,
  newName,
}: {
  path: string;
  name: string;
  depth: number;
  selected: boolean;
  editor: EditorState | null;
  gitKind?: GitDecorKind;
  onSelect: () => void;
  onOpen: () => void;
  onRename: () => void;
  onEditorChange: (value: string) => void;
  onEditorSubmit: () => void;
  onEditorCancel: () => void;
  renameLabel: string;
  ok: string;
  cancel: string;
  newName: string;
}) {
  const renaming = editor?.op === "rename" && editor.path === path;
  if (renaming && editor) {
    return (
      <div
        className="flex items-center gap-1 py-0.5 pr-1"
        style={{ paddingLeft: `${8 + depth * 12}px` }}
      >
        <FileIcon className="size-3.5 shrink-0 text-muted-foreground" />
        <NameForm
          value={editor.value}
          placeholder={newName}
          onChange={onEditorChange}
          onSubmit={onEditorSubmit}
          onCancel={onEditorCancel}
          ok={ok}
          cancel={cancel}
        />
      </div>
    );
  }
  return (
    <div
      className={cn("group flex items-center gap-0.5 py-0.5 pr-1", selected && "bg-muted")}
      style={{ paddingLeft: `${8 + depth * 12}px` }}
    >
      <Button
        type="button"
        variant="ghost"
        className="h-7 min-w-0 flex-1 justify-start gap-1.5 rounded-md px-1.5 text-xs"
        onClick={() => {
          onSelect();
          onOpen();
        }}
      >
        <FileIcon className={cn("size-3.5 shrink-0", gitDecorClass(gitKind) ?? "text-muted-foreground")} />
        <span
          className={cn("min-w-0 flex-1 truncate text-left", gitDecorClass(gitKind))}
          title={name}
        >
          {name}
        </span>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-7 shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
        onClick={onRename}
      >
        <PencilIcon className="size-3.5" />
        <span className="sr-only">{renameLabel}</span>
      </Button>
    </div>
  );
}

function DirNode({
  path,
  name,
  depth,
  selectedPath,
  editor,
  expanded,
  expandedPaths,
  gitStatus,
  onExpandedChange,
  onSelectPath,
  onOpenFile,
  setEditor,
  submitEditor,
  t,
}: {
  path: string;
  name: string;
  depth: number;
  selectedPath: string;
  editor: EditorState | null;
  expanded: boolean;
  expandedPaths: Set<string>;
  gitStatus: GitStatusMap;
  onExpandedChange: (path: string, next: boolean) => void;
  onSelectPath: (path: string) => void;
  onOpenFile: (path: string) => void;
  setEditor: (next: EditorState | null) => void;
  submitEditor: () => void;
  t: (key: MessageKey) => string;
}) {
  const [dir, setDir] = useState<CachedDirectory | null>(() => peekDir(path));
  const [loading, setLoading] = useState(false);
  const selected = selectedPath === path;
  const renaming = editor?.op === "rename" && editor.path === path;
  const gitKind = gitStatus[path];

  useEffect(() => subscribeDir((p, next) => {
    if (p === path) setDir(next);
  }), [path]);

  useEffect(() => {
    if (editor && editor.op !== "rename" && editor.path === path) onExpandedChange(path, true);
  }, [editor, onExpandedChange, path]);

  useEffect(() => {
    if (!expanded) return;
    const cached = peekDir(path);
    if (cached) {
      setDir(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    // Soft refresh when cached (no blank); force only on first expand without cache.
    void loadDir(path, !cached)
      .then((body) => setDir(body))
      .catch(() => {
        if (!cached) toast.error(t("files.openItemFail"));
      })
      .finally(() => setLoading(false));
  }, [expanded, path, t]);

  if (renaming && editor) {
    return (
      <div
        className="flex items-center gap-1 py-0.5 pr-1"
        style={{ paddingLeft: `${8 + depth * 12}px` }}
      >
        <FolderIcon className="size-3.5 shrink-0 text-muted-foreground" />
        <NameForm
          value={editor.value}
          placeholder={t("files.newName")}
          onChange={(value) => setEditor({ ...editor, value })}
          onSubmit={() => void submitEditor()}
          onCancel={() => setEditor(null)}
          ok={t("files.ok")}
          cancel={t("files.cancel")}
        />
      </div>
    );
  }

  return (
    <Collapsible
      open={expanded}
      onOpenChange={(next) => {
        onExpandedChange(path, next);
        if (next) onSelectPath(path);
      }}
    >
      <div
        className={cn("group flex items-center gap-0.5 py-0.5 pr-1", selected && "bg-muted")}
        style={{ paddingLeft: `${8 + depth * 12}px` }}
      >
        <CollapsibleTrigger asChild>
          <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0">
            <ChevronRightIcon
              className={cn("size-3.5 text-muted-foreground transition-transform", expanded && "rotate-90")}
            />
            <span className="sr-only">{expanded ? "Collapse" : "Expand"}</span>
          </Button>
        </CollapsibleTrigger>
        <Button
          type="button"
          variant="ghost"
          className="h-7 min-w-0 flex-1 justify-start gap-1.5 rounded-md px-1.5 text-xs"
          onClick={() => {
            onSelectPath(path);
            onExpandedChange(path, true);
          }}
        >
          <FolderIcon className={cn("size-3.5 shrink-0", gitDecorClass(gitKind) ?? "text-muted-foreground")} />
          <span
            className={cn("min-w-0 flex-1 truncate text-left", gitDecorClass(gitKind))}
            title={name}
          >
            {name}
          </span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7 shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          onClick={() => setEditor({ op: "rename", path, value: name })}
        >
          <PencilIcon className="size-3.5" />
          <span className="sr-only">{t("files.rename")}</span>
        </Button>
      </div>
      <CollapsibleContent>
        {loading && !dir ? (
          <div className="flex items-center gap-2 py-1 text-muted-foreground" style={{ paddingLeft: `${20 + depth * 12}px` }}>
            <Spinner className="size-3.5" />
          </div>
        ) : null}
        {editor && editor.op !== "rename" && editor.path === path ? (
          <CreateRow
            editor={editor}
            depth={depth + 1}
            onChange={(value) => setEditor({ ...editor, value })}
            onSubmit={() => void submitEditor()}
            onCancel={() => setEditor(null)}
            t={t}
          />
        ) : null}
        {dir?.items.map((item: Item) => {
          const childPath = joinPath(path, item.name);
          if (item.kind === "dir") {
            return (
              <DirNode
                key={childPath}
                path={childPath}
                name={item.name}
                depth={depth + 1}
                selectedPath={selectedPath}
                editor={editor}
                expanded={expandedPaths.has(childPath)}
                expandedPaths={expandedPaths}
                gitStatus={gitStatus}
                onExpandedChange={onExpandedChange}
                onSelectPath={onSelectPath}
                onOpenFile={onOpenFile}
                setEditor={setEditor}
                submitEditor={submitEditor}
                t={t}
              />
            );
          }
          return (
            <FileRow
              key={childPath}
              path={childPath}
              name={item.name}
              depth={depth + 1}
              selected={selectedPath === childPath}
              editor={editor}
              gitKind={gitStatus[childPath]}
              onSelect={() => onSelectPath(childPath)}
              onOpen={() => onOpenFile(childPath)}
              onRename={() => setEditor({ op: "rename", path: childPath, value: item.name })}
              onEditorChange={(value) => editor && setEditor({ ...editor, value })}
              onEditorSubmit={() => void submitEditor()}
              onEditorCancel={() => setEditor(null)}
              renameLabel={t("files.rename")}
              ok={t("files.ok")}
              cancel={t("files.cancel")}
              newName={t("files.newName")}
            />
          );
        })}
        {!loading && dir && dir.items.length === 0 && !(editor && editor.op !== "rename" && editor.path === path) ? (
          <p
            className="py-1 text-xs text-muted-foreground"
            style={{ paddingLeft: `${20 + depth * 12}px` }}
          >
            {t("files.empty")}
          </p>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function FileSheet({
  onOpenFile,
  onLeaveWorkspace,
}: {
  onOpenFile: (path: string) => void;
  onLeaveWorkspace: () => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [root, setRoot] = useState<CachedDirectory | null>(() => peekDir(""));
  const [loading, setLoading] = useState(() => !peekDir(""));
  const [selectedPath, setSelectedPath] = useState("");
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [workspaceKey, setWorkspaceKey] = useState("");
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() => new Set());
  const [gitStatus, setGitStatus] = useState<GitStatusMap>({});

  const onExpandedChange = useCallback(
    (path: string, next: boolean) => {
      setExpandedPaths((prev) => {
        const copy = new Set(prev);
        if (next) copy.add(path);
        else copy.delete(path);
        if (workspaceKey) writeExpandedFolders(workspaceKey, [...copy]);
        return copy;
      });
    },
    [workspaceKey],
  );

  const refreshGitStatus = useCallback(async () => {
    try {
      const response = await fetch("/api/git/status", { cache: "no-store" });
      const body = (await response.json()) as { files?: GitStatusMap };
      setGitStatus(body.files && typeof body.files === "object" ? body.files : {});
    } catch {
      setGitStatus({});
    }
  }, []);

  async function submitEditor() {
    if (!editor) return;
    const response = await fetch("/api/files", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ op: editor.op, path: editor.path, name: editor.value }),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) {
      toast.error(body.error || t("files.opFail"));
      return;
    }
    const refreshPath =
      editor.op === "rename"
        ? editor.path.includes("/")
          ? editor.path.slice(0, editor.path.lastIndexOf("/"))
          : ""
        : editor.path;
    setEditor(null);
    dropDir(refreshPath);
    await loadDir(refreshPath, true).catch(() => undefined);
    if (refreshPath !== "") dropDir("");
    await loadRoot(true);
    void refreshGitStatus();
  }

  async function loadRoot(force = false) {
    const cached = peekDir("");
    if (cached) {
      setRoot(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const body = await loadDir("", force);
      setRoot(body);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => subscribeDir((path, next) => {
    if (path === "") setRoot(next);
  }), []);

  useEffect(() => {
    void loadRoot().catch(() => undefined);
    void fetch("/api/workspace", { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json()) as { workspace?: string | null };
        const key = typeof body.workspace === "string" ? body.workspace : "";
        setWorkspaceKey(key);
        if (key) setExpandedPaths(new Set(readExpandedFolders(key)));
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!open) return;
    // Prefer cached tree on open — background soft refresh, not a forced blank reload.
    void loadRoot(false).catch(() => undefined);
    void refreshGitStatus();
    const timer = setInterval(() => {
      void refreshCachedDirs();
      void refreshGitStatus();
    }, 2500);
    return () => clearInterval(timer);
  }, [open, refreshGitStatus]);

  function openFile(relativePath: string) {
    setOpen(false);
    onOpenFile(relativePath);
  }

  async function copyPath() {
    const value = root?.absolute;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t("files.copied"));
    } catch {
      toast.error(t("files.copyFail"));
    }
  }

  async function leaveWorkspace() {
    try {
      const response = await fetch("/api/workspace", { method: "DELETE" });
      if (!response.ok) throw new Error(t("files.leaveFail"));
      resetSheetData();
      setOpen(false);
      onLeaveWorkspace();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("files.leaveFail"));
    }
  }

  function startCreate(op: "create-file" | "create-dir") {
    const peeked = selectedPath ? peekDir(selectedPath) : null;
    const rootDirSelected =
      !!selectedPath &&
      !!root?.items.some((item) => item.kind === "dir" && item.name === selectedPath);
    const createAt =
      peeked || rootDirSelected
        ? selectedPath
        : selectedPath.includes("/")
          ? selectedPath.slice(0, selectedPath.lastIndexOf("/"))
          : "";
    setEditor({ op, path: createAt, value: "" });
  }

  const title = root?.name || t("nav.files");

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) return;
        void refreshCachedDirs().catch(() => toast.error(t("files.openFail")));
        void refreshGitStatus();
      }}
    >
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="size-10 shrink-0 rounded-xl">
          <FolderTreeIcon />
          <span className="sr-only">{t("nav.files")}</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="flex w-[86%] flex-col gap-0 overflow-hidden p-0 sm:max-w-sm">
        <SheetHeader className="border-b pr-12">
          <div className="flex min-w-0 items-center gap-0.5">
            <SheetTitle className="min-w-0 flex-1 truncate text-sm">{title}</SheetTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 shrink-0"
              disabled={!root}
              onClick={() => startCreate("create-dir")}
            >
              <FolderPlusIcon className="size-4" />
              <span className="sr-only">{t("files.folder")}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 shrink-0"
              disabled={!root}
              onClick={() => startCreate("create-file")}
            >
              <FilePlusIcon className="size-4" />
              <span className="sr-only">{t("files.file")}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 shrink-0"
              onClick={() => void copyPath()}
              disabled={!root?.absolute}
            >
              <CopyIcon className="size-4" />
              <span className="sr-only">{t("files.copyPath")}</span>
            </Button>
          </div>
          <SheetDescription className="sr-only">{root?.absolute || title}</SheetDescription>
        </SheetHeader>
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col py-1">
            {loading && !root ? (
              <div className="flex flex-col items-center gap-2 px-2 py-10 text-muted-foreground">
                <Spinner />
                <p className="text-sm">{t("files.loading")}</p>
              </div>
            ) : null}
            {editor && editor.op !== "rename" && editor.path === "" ? (
              <CreateRow
                editor={editor}
                depth={0}
                onChange={(value) => setEditor({ ...editor, value })}
                onSubmit={() => void submitEditor().catch(() => toast.error(t("files.opFail")))}
                onCancel={() => setEditor(null)}
                t={t}
              />
            ) : null}
            {!loading && root && root.items.length === 0 && !(editor && editor.op !== "rename") ? (
              <p className="px-2 py-6 text-center text-sm text-muted-foreground">{t("files.empty")}</p>
            ) : null}
            {root?.items.map((item: Item) => {
              const childPath = item.name;
              if (item.kind === "dir") {
                return (
                  <DirNode
                    key={childPath}
                    path={childPath}
                    name={item.name}
                    depth={0}
                    selectedPath={selectedPath}
                    editor={editor}
                    expanded={expandedPaths.has(childPath)}
                    expandedPaths={expandedPaths}
                    gitStatus={gitStatus}
                    onExpandedChange={onExpandedChange}
                    onSelectPath={setSelectedPath}
                    onOpenFile={openFile}
                    setEditor={setEditor}
                    submitEditor={() => void submitEditor().catch(() => toast.error(t("files.opFail")))}
                    t={t}
                  />
                );
              }
              return (
                <FileRow
                  key={childPath}
                  path={childPath}
                  name={item.name}
                  depth={0}
                  selected={selectedPath === childPath}
                  gitKind={gitStatus[childPath]}
                  editor={editor}
                  onSelect={() => setSelectedPath(childPath)}
                  onOpen={() => openFile(childPath)}
                  onRename={() => setEditor({ op: "rename", path: childPath, value: item.name })}
                  onEditorChange={(value) => editor && setEditor({ ...editor, value })}
                  onEditorSubmit={() => void submitEditor().catch(() => toast.error(t("files.opFail")))}
                  onEditorCancel={() => setEditor(null)}
                  renameLabel={t("files.rename")}
                  ok={t("files.ok")}
                  cancel={t("files.cancel")}
                  newName={t("files.newName")}
                />
              );
            })}
          </div>
        </ScrollArea>
        <div className="border-t px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button
            variant="secondary"
            className="h-10 w-full justify-start rounded-xl"
            onClick={() => void leaveWorkspace()}
          >
            <LogOutIcon />
            {t("files.changeDir")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
