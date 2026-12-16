/** Persist unsent composer text per workspace + thread (survives crash/reload/leave). */

const PREFIX = "cursor-mobile:composer-draft:";

/** Bind aliases for the Cursor Mobile self-dev tree. */
const WORKSPACE_ALIASES: Record<string, string> = {
  "/root/Project/cursormobile": "/root/cursormobile",
  "/root/cursormobile": "/root/cursormobile",
};

export function canonicalWorkspace(workspace: string) {
  const raw = workspace.trim().replace(/\\/g, "/").replace(/\/+$/, "");
  if (!raw) return "_";
  return WORKSPACE_ALIASES[raw] ?? raw;
}

function aliasKeys(workspace: string) {
  const canon = canonicalWorkspace(workspace);
  const keys = new Set<string>([canon]);
  for (const [from, to] of Object.entries(WORKSPACE_ALIASES)) {
    if (to === canon) keys.add(from);
  }
  if (workspace.trim()) keys.add(workspace.trim());
  return [...keys];
}

function storageKey(workspace: string, threadId: string) {
  return `${PREFIX}${encodeURIComponent(canonicalWorkspace(workspace))}:${encodeURIComponent(threadId || "live")}`;
}

export function readComposerDraft(workspace: string, threadId: string): string {
  if (typeof window === "undefined" || !workspace) return "";
  try {
    for (const ws of aliasKeys(workspace)) {
      const value = window.localStorage.getItem(
        `${PREFIX}${encodeURIComponent(ws)}:${encodeURIComponent(threadId || "live")}`,
      );
      if (value) {
        // Migrate legacy alias keys onto the canonical slot.
        if (ws !== canonicalWorkspace(workspace)) {
          writeComposerDraft(workspace, threadId, value);
        }
        return value;
      }
    }
    // Pre-resolve race wrote under "default" before /api/workspace returned.
    if (canonicalWorkspace(workspace) !== "default") {
      const orphan = window.localStorage.getItem(
        `${PREFIX}${encodeURIComponent("default")}:${encodeURIComponent(threadId || "live")}`,
      );
      if (orphan) {
        writeComposerDraft(workspace, threadId, orphan);
        return orphan;
      }
    }
    return "";
  } catch {
    return "";
  }
}

let draftSyncTimer: ReturnType<typeof setTimeout> | null = null;
let draftSyncPending: { workspace: string; threadId: string; text: string } | null = null;

function queueDraftServerSync(workspace: string, threadId: string, text: string) {
  draftSyncPending = { workspace, threadId, text };
  if (draftSyncTimer) clearTimeout(draftSyncTimer);
  draftSyncTimer = setTimeout(() => {
    const pending = draftSyncPending;
    draftSyncPending = null;
    draftSyncTimer = null;
    if (!pending || typeof window === "undefined") return;
    void fetch("/api/drafts", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threadId: pending.threadId || "live", text: pending.text }),
    }).catch(() => undefined);
  }, 400);
}

/** DB is source of truth; localStorage is a hot cache. Seed LS from DB on open. */
export async function hydrateComposerDraft(workspace: string, threadId: string): Promise<string> {
  const local = readComposerDraft(workspace, threadId);
  if (typeof window === "undefined" || !workspace || !threadId) return local;
  try {
    const response = await fetch(`/api/drafts?threadId=${encodeURIComponent(threadId || "live")}`, {
      cache: "no-store",
    });
    if (!response.ok) return local;
    const body = (await response.json()) as { text?: string };
    const remote = typeof body.text === "string" ? body.text : "";
    if (remote) {
      // Cache DB text locally without re-PUT (writeComposerDraft would echo to server).
      try {
        window.localStorage.setItem(storageKey(workspace, threadId), remote);
      } catch {
        /* quota */
      }
      return remote;
    }
    // Empty DB + local draft → push local up so @paths survive after storage-only edits.
    if (local) queueDraftServerSync(workspace, threadId, local);
    return local;
  } catch {
    return local;
  }
}

export function writeComposerDraft(workspace: string, threadId: string, text: string) {
  if (typeof window === "undefined" || !workspace) return;
  try {
    const key = storageKey(workspace, threadId);
    if (!text) {
      for (const ws of aliasKeys(workspace)) {
        window.localStorage.removeItem(
          `${PREFIX}${encodeURIComponent(ws)}:${encodeURIComponent(threadId || "live")}`,
        );
      }
      queueDraftServerSync(workspace, threadId, "");
      return;
    }
    window.localStorage.setItem(key, text);
    // Drop stale alias copies so leave/re-enter always hits one key.
    for (const ws of aliasKeys(workspace)) {
      const other = `${PREFIX}${encodeURIComponent(ws)}:${encodeURIComponent(threadId || "live")}`;
      if (other !== key) window.localStorage.removeItem(other);
    }
    queueDraftServerSync(workspace, threadId, text);
  } catch {
    /* quota / private mode */
  }
}

export function clearComposerDraft(workspace: string, threadId: string) {
  writeComposerDraft(workspace, threadId, "");
}
