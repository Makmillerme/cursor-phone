import type { Terminal } from "@xterm/xterm";

const MOVE_THRESHOLD_PX = 10;
const LONG_PRESS_MS = 450;
const PX_PER_LINE = 12;

export type TermTouchOptions = {
  /** Short tap — open soft keyboard / focus stdin. */
  onRequestFocus?: () => void;
  enabled?: () => boolean;
};

function targetEl(term: Terminal, host: HTMLElement): HTMLElement {
  return (term.element as HTMLElement | null) ?? host;
}

function fireMouse(
  el: HTMLElement,
  type: "mousedown" | "mousemove" | "mouseup",
  clientX: number,
  clientY: number,
  buttons: number,
  detail = 0,
) {
  el.dispatchEvent(
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX,
      clientY,
      screenX: clientX,
      screenY: clientY,
      button: 0,
      buttons,
      detail,
    }),
  );
}

/**
 * Mobile gestures for xterm 6:
 * - vertical drag → scrollLines (12px/line)
 * - long-press + drag → native SelectionService via synthetic mouse events
 * - short tap → onRequestFocus (soft keyboard)
 */
export function attachTermTouch(
  term: Terminal,
  host: HTMLElement,
  options: TermTouchOptions = {},
): () => void {
  let mode: "idle" | "pending" | "scroll" | "select" = "idle";
  let startX = 0;
  let startY = 0;
  let lastY = 0;
  let accumY = 0;
  let longTimer: ReturnType<typeof setTimeout> | null = null;
  let activeId: number | null = null;

  const clearLong = () => {
    if (longTimer) {
      clearTimeout(longTimer);
      longTimer = null;
    }
  };

  const findTouch = (list: TouchList, id: number) => {
    for (let i = 0; i < list.length; i += 1) {
      const item = list.item(i);
      if (item && item.identifier === id) return item;
    }
    return null;
  };

  const onStart = (event: TouchEvent) => {
    if (options.enabled && !options.enabled()) return;
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    if (!touch) return;
    activeId = touch.identifier;
    mode = "pending";
    startX = touch.clientX;
    startY = touch.clientY;
    lastY = touch.clientY;
    accumY = 0;
    clearLong();
    longTimer = setTimeout(() => {
      if (mode !== "pending" || activeId == null) return;
      mode = "select";
      const el = targetEl(term, host);
      fireMouse(el, "mousedown", startX, startY, 1, 1);
      try {
        navigator.vibrate?.(10);
      } catch {
        /* optional */
      }
    }, LONG_PRESS_MS);
  };

  const onMove = (event: TouchEvent) => {
    if (activeId == null) return;
    const touch = findTouch(event.touches, activeId) ?? findTouch(event.changedTouches, activeId);
    if (!touch) return;

    const dx = touch.clientX - startX;
    const dy = touch.clientY - startY;

    if (mode === "pending") {
      if (Math.hypot(dx, dy) <= MOVE_THRESHOLD_PX) return;
      clearLong();
      if (Math.abs(dy) >= Math.abs(dx) * 0.7) {
        mode = "scroll";
        event.preventDefault();
      } else {
        mode = "idle";
        activeId = null;
        return;
      }
    }

    if (mode === "scroll") {
      event.preventDefault();
      const delta = touch.clientY - lastY;
      lastY = touch.clientY;
      accumY += delta;
      const lines = Math.trunc(accumY / PX_PER_LINE);
      if (lines !== 0) {
        // Natural touch: finger up → content up (newer lines). xterm scrollLines(+)=down.
        term.scrollLines(-lines);
        accumY -= lines * PX_PER_LINE;
      }
      return;
    }

    if (mode === "select") {
      event.preventDefault();
      fireMouse(targetEl(term, host), "mousemove", touch.clientX, touch.clientY, 1);
    }
  };

  const onEnd = (event: TouchEvent) => {
    if (activeId == null) return;
    const touch = findTouch(event.changedTouches, activeId);
    if (!touch) return;
    clearLong();
    if (mode === "pending") {
      options.onRequestFocus?.();
    } else if (mode === "select") {
      event.preventDefault();
      fireMouse(targetEl(term, host), "mouseup", touch.clientX, touch.clientY, 0);
    }
    mode = "idle";
    activeId = null;
  };

  const onCancel = () => {
    clearLong();
    if (mode === "select") {
      fireMouse(targetEl(term, host), "mouseup", startX, startY, 0);
    }
    mode = "idle";
    activeId = null;
  };

  const optsPassive: AddEventListenerOptions = { passive: true, capture: true };
  const optsMove: AddEventListenerOptions = { passive: false, capture: true };
  host.addEventListener("touchstart", onStart, optsPassive);
  host.addEventListener("touchmove", onMove, optsMove);
  host.addEventListener("touchend", onEnd, optsMove);
  host.addEventListener("touchcancel", onCancel, optsPassive);

  return () => {
    clearLong();
    host.removeEventListener("touchstart", onStart, true);
    host.removeEventListener("touchmove", onMove, true);
    host.removeEventListener("touchend", onEnd, true);
    host.removeEventListener("touchcancel", onCancel, true);
  };
}
