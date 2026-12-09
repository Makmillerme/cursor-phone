"use client";

import { useEffect, useRef, useState, type TouchEvent, type WheelEvent } from "react";

import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function ImagePreviewDialog({
  path,
  src,
  title,
  open,
  onOpenChange,
}: {
  path?: string | null;
  src?: string | null;
  title?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const name =
    title?.trim() ||
    (path ? path.replaceAll("\\", "/").split("/").pop() : undefined) ||
    t("files.previewTitle");
  const imageSrc = src || (path ? `/api/files?media=1&path=${encodeURIComponent(path)}` : "");
  const subtitle = path || "";
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const pinchRef = useRef<{ distance: number; scale: number } | null>(null);
  const panRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const lastTapRef = useRef(0);

  useEffect(() => {
    if (!open) {
      setScale(1);
      setOffset({ x: 0, y: 0 });
      pinchRef.current = null;
      panRef.current = null;
    }
  }, [open, imageSrc]);

  function clampScale(value: number) {
    return Math.min(4, Math.max(1, value));
  }

  function onWheel(event: WheelEvent<HTMLDivElement>) {
    if (!imageSrc) return;
    event.preventDefault();
    const next = clampScale(scale + (event.deltaY < 0 ? 0.15 : -0.15));
    setScale(next);
    if (next <= 1) setOffset({ x: 0, y: 0 });
  }

  function onTouchStart(event: TouchEvent<HTMLDivElement>) {
    if (event.touches.length === 2) {
      const [a, b] = [event.touches[0], event.touches[1]];
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      pinchRef.current = { distance, scale };
      panRef.current = null;
      return;
    }
    if (event.touches.length === 1 && scale > 1) {
      const touch = event.touches[0];
      panRef.current = { x: touch.clientX, y: touch.clientY, ox: offset.x, oy: offset.y };
    }
  }

  function onTouchMove(event: TouchEvent<HTMLDivElement>) {
    if (event.touches.length === 2 && pinchRef.current) {
      event.preventDefault();
      const [a, b] = [event.touches[0], event.touches[1]];
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const next = clampScale(pinchRef.current.scale * (distance / Math.max(1, pinchRef.current.distance)));
      setScale(next);
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return;
    }
    if (event.touches.length === 1 && panRef.current && scale > 1) {
      event.preventDefault();
      const touch = event.touches[0];
      setOffset({
        x: panRef.current.ox + (touch.clientX - panRef.current.x),
        y: panRef.current.oy + (touch.clientY - panRef.current.y),
      });
    }
  }

  function onTouchEnd() {
    pinchRef.current = null;
    panRef.current = null;
  }

  function onDoubleTap() {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      if (scale > 1) {
        setScale(1);
        setOffset({ x: 0, y: 0 });
      } else {
        setScale(2.5);
      }
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] max-w-[min(96vw,40rem)] flex-col gap-3 overflow-hidden p-4">
        <DialogHeader>
          <DialogTitle className="wrap-anywhere break-all text-sm">{name}</DialogTitle>
          {subtitle ? (
            <DialogDescription className="wrap-anywhere break-all text-xs">{subtitle}</DialogDescription>
          ) : (
            <DialogDescription className="sr-only">{name}</DialogDescription>
          )}
        </DialogHeader>
        {imageSrc ? (
          <>
            <div
              className="relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden rounded-xl bg-muted/30 p-2"
              onWheel={onWheel}
              onTouchStart={onTouchStart}
              onTouchMove={onTouchMove}
              onTouchEnd={onTouchEnd}
              onTouchCancel={onTouchEnd}
              onClick={onDoubleTap}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageSrc}
                alt={name}
                draggable={false}
                className="max-h-[70vh] max-w-full select-none object-contain"
                style={{
                  transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
                  transformOrigin: "center center",
                  transition: pinchRef.current || panRef.current ? undefined : "transform 120ms ease-out",
                }}
              />
            </div>
            <div className="flex items-center justify-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={scale <= 1}
                onClick={() => {
                  const next = clampScale(scale - 0.5);
                  setScale(next);
                  if (next <= 1) setOffset({ x: 0, y: 0 });
                }}
              >
                −
              </Button>
              <span className="min-w-12 text-center text-xs text-muted-foreground">{Math.round(scale * 100)}%</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={scale >= 4}
                onClick={() => setScale(clampScale(scale + 0.5))}
              >
                +
              </Button>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
