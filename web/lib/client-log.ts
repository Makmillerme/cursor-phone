export type ClientLogEntry = {
  at: string;
  scope: string;
  message: string;
  stack?: string;
  url?: string;
};

const MAX = 100;
const KEY = "cursor-mobile-client-log";
const buffer: ClientLogEntry[] = [];
let installed = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function loadStored() {
  if (typeof window === "undefined") return;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return;
    const rows = JSON.parse(raw) as ClientLogEntry[];
    if (Array.isArray(rows)) {
      buffer.splice(0, buffer.length, ...rows.slice(-MAX));
    }
  } catch {
    return;
  }
}

function persist() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(buffer.slice(-MAX)));
  } catch {
    return;
  }
}

function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    const latest = buffer.slice(-20);
    if (latest.length === 0) return;
    void fetch("/api/diagnostics", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ entries: latest }),
      keepalive: true,
    }).catch(() => undefined);
  }, 800);
}

export function peekClientLog() {
  if (buffer.length === 0) loadStored();
  return [...buffer];
}

export function logClientError(scope: string, error: unknown, extra?: { url?: string }) {
  if (buffer.length === 0) loadStored();
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "Unknown error";
  const stack = error instanceof Error ? error.stack : undefined;
  const entry: ClientLogEntry = {
    at: new Date().toISOString(),
    scope,
    message: message.slice(0, 2000),
    ...(stack ? { stack: stack.slice(0, 8000) } : {}),
    ...(extra?.url ? { url: extra.url } : {}),
  };
  buffer.push(entry);
  if (buffer.length > MAX) buffer.splice(0, buffer.length - MAX);
  persist();
  scheduleFlush();
  return entry;
}

export function installClientLog() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  loadStored();
  window.addEventListener("error", (event) => {
    logClientError("window.error", event.error || event.message, { url: event.filename });
  });
  window.addEventListener("unhandledrejection", (event) => {
    logClientError("unhandledrejection", event.reason);
  });
}
