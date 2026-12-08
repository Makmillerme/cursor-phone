"use client";

import {
  CheckIcon,
  ChevronLeftIcon,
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
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n-provider";
import {
  dropDir,
  loadDir,
  peekDir,
  resetSheetData,
  subscribeDir,
  type CachedDirectory,
} from "@/lib/sheet-data";
import { Button } from "@/components/ui/button";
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

type Directory = CachedDirectory;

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
        className="h-9 min-w-0 flex-1 font-mono text-sm"
      />
      <Button type="button" size="icon" className="size-8 shrink-0" disabled={!value.trim()} onClick={onSubmit}>
        <CheckIcon className="size-4" />
        <span className="sr-only">{ok}</span>
      </Button>
      <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" onClick={onCancel}>
        <XIcon className="size-4" />
        <span className="sr-only">{cancel}</span>
      </Button>
    </div>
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
  const [directory, setDirectory] = useState<Directory | null>(() => peekDir(""));
  const [loading, setLoading] = useState(!peekDir(""));
  const [editor, setEditor] = useState<{
    op: "create-file" | "create-dir" | "rename";
    path: string;
    value: string;
  } | null>(null);

  async function submitEditor() {
    if (!editor || !directory) return;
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
    setEditor(null);
    dropDir(directory.path);
    await load(directory.path, true);
  }

  async function load(relativePath: string, force = false) {
    const cached = peekDir(relativePath);
    if (cached) {
      setDirectory(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const body = await loadDir(relativePath, force);
      setDirectory(body);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => subscribeDir((path, next) => {
    setDirectory((current) => (current && current.path === path ? next : current));
  }), []);

  useEffect(() => {
    void load("").catch(() => undefined);
  }, []);

  function openFile(relativePath: string) {
    setOpen(false);
    onOpenFile(relativePath);
  }

  async function copyPath() {
    const value = directory?.absolute;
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

  const title = directory?.name || t("nav.files");

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) return;
        const path = directory?.path ?? "";
        void load(path).catch(() => toast.error(t("files.openFail")));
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
          <div className="flex min-w-0 items-center gap-1">
            <SheetTitle className="min-w-0 flex-1 truncate font-mono text-sm">{title}</SheetTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 shrink-0"
              onClick={() => void copyPath()}
              disabled={!directory?.absolute}
            >
              <CopyIcon className="size-4" />
              <span className="sr-only">{t("files.copyPath")}</span>
            </Button>
          </div>
          <SheetDescription className="truncate font-mono text-xs">
            {directory?.absolute || "…"}
          </SheetDescription>
        </SheetHeader>
        {directory && directory.parent !== null ? (
          <div className="px-2 pt-2">
            <Button
              variant="ghost"
              className="h-9 w-full justify-start rounded-xl px-2"
              onClick={() =>
                void load(directory.parent ?? "").catch(() => toast.error(t("files.openFail")))
              }
            >
              <ChevronLeftIcon />
              {t("files.back")}
            </Button>
          </div>
        ) : null}
        <div className="flex items-center gap-1 px-2 pt-2">
          <Button
            variant="ghost"
            size="sm"
            className="rounded-xl"
            disabled={!directory}
            onClick={() => directory && setEditor({ op: "create-dir", path: directory.path, value: "" })}
          >
            <FolderPlusIcon />
            {t("files.folder")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="rounded-xl"
            disabled={!directory}
            onClick={() => directory && setEditor({ op: "create-file", path: directory.path, value: "" })}
          >
            <FilePlusIcon />
            {t("files.file")}
          </Button>
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-0.5 px-2 py-2">
            {editor && editor.op !== "rename" ? (
              <div className="flex items-center gap-2 rounded-xl px-2 py-1">
                {editor.op === "create-dir" ? (
                  <FolderPlusIcon className="size-4 shrink-0 text-muted-foreground" />
                ) : (
                  <FilePlusIcon className="size-4 shrink-0 text-muted-foreground" />
                )}
                <NameForm
                  value={editor.value}
                  placeholder={editor.op === "create-dir" ? t("files.folderName") : t("files.fileName")}
                  onChange={(value) => setEditor({ ...editor, value })}
                  onSubmit={() => void submitEditor().catch(() => toast.error(t("files.opFail")))}
                  onCancel={() => setEditor(null)}
                  ok={t("files.ok")}
                  cancel={t("files.cancel")}
                />
              </div>
            ) : null}
            {loading && !directory ? (
              <div className="flex flex-col items-center gap-2 px-2 py-10 text-muted-foreground">
                <Spinner />
                <p className="text-sm">{t("files.loading")}</p>
              </div>
            ) : null}
            {!loading && directory && directory.items.length === 0 && !(editor && editor.op !== "rename") ? (
              <p className="px-2 py-6 text-center text-sm text-muted-foreground">{t("files.empty")}</p>
            ) : null}
            {directory?.items.map((item: Item) => {
              const nextPath = directory.path ? `${directory.path}/${item.name}` : item.name;
              const renaming = editor?.op === "rename" && editor.path === nextPath;
              return (
                <div key={nextPath} className="flex items-center gap-1">
                  {renaming && editor ? (
                    <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1">
                      {item.kind === "dir" ? (
                        <FolderIcon className="size-4 shrink-0 text-muted-foreground" />
                      ) : (
                        <FileIcon className="size-4 shrink-0 text-muted-foreground" />
                      )}
                      <NameForm
                        value={editor.value}
                        placeholder={t("files.newName")}
                        onChange={(value) => setEditor({ ...editor, value })}
                        onSubmit={() => void submitEditor().catch(() => toast.error(t("files.opFail")))}
                        onCancel={() => setEditor(null)}
                        ok={t("files.ok")}
                        cancel={t("files.cancel")}
                      />
                    </div>
                  ) : (
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-auto min-w-0 flex-1 justify-start gap-2 rounded-xl px-2 py-2"
                        onClick={() => {
                          if (item.kind === "dir") {
                            void load(nextPath).catch(() => toast.error(t("files.openItemFail")));
                            return;
                          }
                          openFile(nextPath);
                        }}
                      >
                        {item.kind === "dir" ? (
                          <FolderIcon className="size-4 shrink-0 text-muted-foreground" />
                        ) : (
                          <FileIcon className="size-4 shrink-0 text-muted-foreground" />
                        )}
                        <span className="truncate font-mono text-sm">{item.name}</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 shrink-0"
                        onClick={() => setEditor({ op: "rename", path: nextPath, value: item.name })}
                      >
                        <PencilIcon className="size-4" />
                        <span className="sr-only">{t("files.rename")}</span>
                      </Button>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </ScrollArea>
        {directory && directory.parent === null ? (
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
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
