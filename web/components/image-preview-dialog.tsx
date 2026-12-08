"use client";

import { useI18n } from "@/components/i18n-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function ImagePreviewDialog({
  path,
  open,
  onOpenChange,
}: {
  path: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const name = path?.replace(/\\/g, "/").split("/").pop() || t("files.previewTitle");
  const src = path ? `/api/files?media=1&path=${encodeURIComponent(path)}` : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] max-w-[min(96vw,40rem)] flex-col gap-3 overflow-hidden p-4">
        <DialogHeader>
          <DialogTitle className="wrap-anywhere break-all text-sm">{name}</DialogTitle>
          <DialogDescription className="wrap-anywhere break-all text-xs">{path || ""}</DialogDescription>
        </DialogHeader>
        {src ? (
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-xl bg-muted/30 p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={name} className="max-h-[70vh] max-w-full object-contain" />
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
