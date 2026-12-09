"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  CopyIcon,
  MessageSquareIcon,
  Redo2Icon,
  SaveIcon,
  Undo2Icon,
  WrenchIcon,
  XIcon,
} from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/components/i18n-provider";
import { cn } from "@/lib/utils";
import type { EditorFabPos } from "@/lib/editor-session";

const SIZE = 52;
const MARGIN = 12;
const HOLD_MS = 280;
const DRAG_PX = 10;
/** Match chat jump «Вниз»: frosted bg-background/80 + backdrop-blur. */

type EditorFabProps = {
  containerRef: { current: HTMLElement | null };
  position: EditorFabPos | null;
  onPosition: (pos: EditorFabPos | null) => void;
  disabled?: boolean;
  canSave?: boolean;
  canSaveAll?: boolean;
  canRevert?: boolean;
  hasActive?: boolean;
  hasOthers?: boolean;
  onSave: () => void;
  onSaveAll: () => void;
  onInsert: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onClose: () => void;
  onCloseOthers: () => void;
  onCloseAll: () => void;
  onRevert: () => void;
  onCopyPath: () => void;
};

export function EditorFab({
  containerRef,
  position,
  onPosition,
  disabled,
  canSave,
  canSaveAll,
  canRevert,
  hasActive,
  hasOthers,
  onSave,
  onSaveAll,
  onInsert,
  onUndo,
  onRedo,
  onClose,
  onCloseOthers,
  onCloseAll,
  onRevert,
  onCopyPath,
}: EditorFabProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<EditorFabPos | null>(position);
  const [dragMode, setDragMode] = useState(false);
  const holdTimer = useRef<number | null>(null);
  const latestPos = useRef<EditorFabPos | null>(position);
  const suppressOpen = useRef(false);
  const openRef = useRef(open);
  const openOnDown = useRef(false);
  openRef.current = open;
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    dragMode: boolean;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    // Parent null means unset — keep local/module placement.
    if (!position) return;
    setPos(position);
    latestPos.current = position;
  }, [position]);

  function clamp(next: EditorFabPos): EditorFabPos {
    const box = containerRef.current;
    if (!box) return next;
    const w = box.clientWidth;
    const h = box.clientHeight;
    // Never clamp into a collapsed pane (tab switch / CM remount).
    if (w < SIZE + MARGIN * 2 || h < SIZE + MARGIN * 2) return next;
    const maxX = Math.max(MARGIN, w - SIZE - MARGIN);
    const maxY = Math.max(MARGIN, h - SIZE - MARGIN);
    return {
      x: Math.min(maxX, Math.max(MARGIN, next.x)),
      y: Math.min(maxY, Math.max(MARGIN, next.y)),
    };
  }

  function defaultPos(): EditorFabPos {
    const box = containerRef.current;
    if (!box) return { x: MARGIN, y: MARGIN };
    return clamp({
      x: box.clientWidth - SIZE - MARGIN,
      y: box.clientHeight - SIZE - MARGIN,
    });
  }

  function clearHold() {
    if (holdTimer.current) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  }

  function enterDragMode(state: NonNullable<typeof drag.current>) {
    if (state.dragMode) return;
    state.dragMode = true;
    suppressOpen.current = true;
    setDragMode(true);
    setOpen(false);
    const locked = latestPos.current ? clamp(latestPos.current) : defaultPos();
    state.origX = locked.x;
    state.origY = locked.y;
    latestPos.current = locked;
    setPos(locked);
  }

  function onPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || disabled) return;
    // Do NOT preventDefault here — on Android WebView it kills the pointer stream
    // and breaks hold/drag. Menu open is gated via onOpenChange + short-tap setOpen.
    event.stopPropagation();

    const current = latestPos.current ? clamp(latestPos.current) : defaultPos();
    // Remember open state for toggle on short tap; do not close here or pointerUp always re-opens.
    openOnDown.current = openRef.current;
    suppressOpen.current = false;
    setDragMode(false);
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origX: current.x,
      origY: current.y,
      dragMode: false,
      moved: false,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* capture optional */
    }
    clearHold();
    holdTimer.current = window.setTimeout(() => {
      const state = drag.current;
      if (!state) return;
      enterDragMode(state);
    }, HOLD_MS);
  }

  function onPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    const dist = Math.hypot(dx, dy);

    if (!state.dragMode) {
      if (dist < DRAG_PX) return;
      clearHold();
      enterDragMode(state);
    }

    state.moved = true;
    const next = clamp({ x: state.origX + dx, y: state.origY + dy });
    latestPos.current = next;
    setPos(next);
  }

  function endPointer(event: React.PointerEvent<HTMLButtonElement>) {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    clearHold();
    drag.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* already released */
    }

    const wasDrag = state.dragMode;
    setDragMode(false);

    if (wasDrag) {
      const next = latestPos.current ? clamp(latestPos.current) : defaultPos();
      latestPos.current = next;
      setPos(next);
      // Always persist after drag mode so tab switches keep the chip.
      onPosition(next);
      setOpen(false);
      window.setTimeout(() => {
        suppressOpen.current = false;
      }, 50);
      return;
    }

    suppressOpen.current = false;
    // Short tap toggles tools panel (second tap closes).
    setOpen(!openOnDown.current);
  }

  // Do not clamp on render — transient pane sizes during tab switch must not move the chip.
  const style: CSSProperties = pos
    ? { left: pos.x, top: pos.y, right: "auto", bottom: "auto" }
    : { right: MARGIN, bottom: MARGIN, left: "auto", top: "auto" };

  const chipStyle: CSSProperties = {
    width: SIZE,
    height: SIZE,
  };

  return (
    <div
      className="pointer-events-none absolute z-30"
      style={{ ...style, width: SIZE, height: SIZE }}
    >
      <DropdownMenu
        open={open}
        modal={false}
        onOpenChange={(next) => {
          if (next && suppressOpen.current) return;
          if (next && drag.current) return;
          setOpen(next);
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label={t("editor.tools")}
            className={cn(
              "pointer-events-auto inline-flex size-[52px] items-center justify-center",
              "rounded-full touch-none select-none outline-none",
              // Same frosted chip as chat jumpBottom.
              "border border-border/50 bg-background/80 text-foreground shadow-md backdrop-blur-md",
              dragMode ? "scale-110 bg-background/90" : "hover:bg-background/90",
              "focus-visible:ring-2 focus-visible:ring-ring/40",
              disabled ? "pointer-events-none" : null,
            )}
            style={chipStyle}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endPointer}
            onPointerCancel={endPointer}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onContextMenu={(event) => event.preventDefault()}
          >
            <WrenchIcon className="size-5" strokeWidth={2.25} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          align="end"
          sideOffset={10}
          className="min-w-52"
          onCloseAutoFocus={(event) => {
            // Prevent focus bounce into CodeMirror (visible remount/flash on Android).
            event.preventDefault();
          }}
        >
          <DropdownMenuLabel>{t("editor.tools")}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!canSave || !hasActive} onSelect={() => onSave()}>
            <SaveIcon />
            {t("editor.save")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!canSaveAll} onSelect={() => onSaveAll()}>
            <SaveIcon />
            {t("editor.saveAll")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!hasActive} onSelect={() => onInsert()}>
            <MessageSquareIcon />
            {t("files.insert")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!hasActive} onSelect={() => onUndo()}>
            <Undo2Icon />
            {t("editor.undo")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!hasActive} onSelect={() => onRedo()}>
            <Redo2Icon />
            {t("editor.redo")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!canRevert || !hasActive} onSelect={() => onRevert()}>
            <XIcon />
            {t("editor.revert")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!hasActive} onSelect={() => onClose()}>
            <XIcon />
            {t("editor.close")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!hasOthers} onSelect={() => onCloseOthers()}>
            {t("editor.closeOthers")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!hasActive} onSelect={() => onCloseAll()}>
            {t("editor.closeAll")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!hasActive} onSelect={() => onCopyPath()}>
            <CopyIcon />
            {t("editor.copyPath")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
