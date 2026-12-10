"use client";

/** System Back navigates inside Cursor Mobile; never leaves the app. */

export type AppBackHandler = () => boolean;

const handlers: AppBackHandler[] = [];

export function registerAppBackHandler(handler: AppBackHandler) {
  handlers.push(handler);
  return () => {
    const index = handlers.lastIndexOf(handler);
    if (index >= 0) handlers.splice(index, 1);
  };
}

function dismissTopOverlay(): boolean {
  if (typeof document === "undefined") return false;

  // radix-nova may expose open as data-state=open and/or data-open.
  const openSheet = document.querySelector(
    '[data-slot="sheet-content"][data-state="open"], [data-slot="sheet-content"][data-open]',
  );
  if (openSheet instanceof HTMLElement) {
    const closeBtn = openSheet.querySelector('[data-slot="sheet-close"]');
    if (closeBtn instanceof HTMLElement) {
      closeBtn.click();
      return true;
    }
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return true;
  }

  const openDialog = document.querySelector(
    '[role="dialog"][data-state="open"]:not([data-slot="sheet-content"]), [role="dialog"][data-open]:not([data-slot="sheet-content"])',
  );
  if (openDialog) {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return true;
  }

  return false;
}

function runInAppBack(): boolean {
  if (dismissTopOverlay()) return true;
  for (let i = handlers.length - 1; i >= 0; i -= 1) {
    try {
      if (handlers[i]?.()) return true;
    } catch {
      /* ignore handler errors */
    }
  }
  return false;
}

export function installStayInAppBack() {
  if (typeof window === "undefined") return () => undefined;

  const trap = () => {
    try {
      window.history.pushState({ cursorMobileStay: 1 }, "", window.location.href);
    } catch {
      /* ignore */
    }
  };

  trap();
  const onPopState = () => {
    runInAppBack();
    // Always re-trap so Chrome/Android never leave the app document.
    trap();
  };
  window.addEventListener("popstate", onPopState);
  return () => {
    window.removeEventListener("popstate", onPopState);
  };
}
