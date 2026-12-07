"use client";

import { ChevronLeftIcon, FileIcon, FolderIcon, FolderTreeIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

type Item = { name: string; kind: "dir" | "file" };

type Directory = {
  path: string;
  parent: string | null;
  items: Item[];
};

export function FileSheet({ onInsert }: { onInsert: (path: string) => void }) {
  const [open, setOpen] = useState(false);
  const [directory, setDirectory] = useState<Directory | null>(null);
  const [preview, setPreview] = useState<{ path: string; text: string } | null>(null);

  async function load(relativePath: string) {
    const response = await fetch(`/api/files?path=${encodeURIComponent(relativePath)}`);
    const body = (await response.json()) as Directory & { error?: string };
    if (!response.ok) throw new Error(body.error || "Не вдалося відкрити теку");
    setPreview(null);
    setDirectory(body);
  }

  async function openFile(relativePath: string) {
    const response = await fetch(
      `/api/files?preview=1&path=${encodeURIComponent(relativePath)}`,
    );
    const body = (await response.json()) as { path?: string; text?: string; error?: string };
    if (!response.ok || !body.path) throw new Error(body.error || "Не вдалося прочитати файл");
    setPreview({ path: body.path, text: body.text ?? "" });
  }

  const crumb = directory?.path ? directory.path.split("/").at(-1) : "root";

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next && !directory) {
          void load("").catch(() => toast.error("Не вдалося відкрити теку"));
        }
      }}
    >
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="size-10 shrink-0 rounded-xl">
          <FolderTreeIcon />
          <span className="sr-only">Файли</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-[86%] gap-0 p-0 sm:max-w-sm">
        <SheetHeader className="border-b pr-12">
          <SheetTitle className="truncate font-mono text-sm">{crumb}</SheetTitle>
          <SheetDescription className="truncate font-mono text-xs">
            /{directory?.path || "root"}
          </SheetDescription>
        </SheetHeader>
        {directory?.parent !== null && directory ? (
          <div className="px-2 pt-2">
            <Button
              variant="ghost"
              className="h-9 w-full justify-start rounded-xl px-2"
              onClick={() => void load(directory.parent ?? "").catch(() => toast.error("Не вдалося відкрити теку"))}
            >
              <ChevronLeftIcon />
              Назад
            </Button>
          </div>
        ) : null}
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-0.5 px-2 py-2">
            {directory?.items.map((item) => {
              const nextPath = directory.path ? `${directory.path}/${item.name}` : item.name;
              return (
                <button
                  key={nextPath}
                  type="button"
                  onClick={() => {
                    const action = item.kind === "dir" ? load(nextPath) : openFile(nextPath);
                    void action.catch(() => toast.error("Не вдалося відкрити"));
                  }}
                  className="flex items-center gap-2 rounded-xl px-2 py-2 text-left hover:bg-muted"
                >
                  {item.kind === "dir" ? (
                    <FolderIcon className="size-4 shrink-0 text-muted-foreground" />
                  ) : (
                    <FileIcon className="size-4 shrink-0 text-muted-foreground" />
                  )}
                  <span className="truncate font-mono text-sm">{item.name}</span>
                </button>
              );
            })}
          </div>
          {preview ? (
            <div className="flex flex-col gap-2 border-t px-3 py-3">
              <p className="truncate font-mono text-xs text-muted-foreground">{preview.path}</p>
              <pre className="max-h-64 overflow-auto font-mono text-xs whitespace-pre-wrap">
                {preview.text}
              </pre>
              <Button
                variant="secondary"
                className="h-9 rounded-xl"
                onClick={() => {
                  onInsert(preview.path);
                  setOpen(false);
                }}
              >
                Вставити в чат
              </Button>
            </div>
          ) : null}
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
