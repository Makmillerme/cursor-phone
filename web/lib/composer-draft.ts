/** Persist unsent composer text per workspace + thread (survives crash/reload). */

const PREFIX = "cursor-mobile:composer-draft:";

function safeKey(workspace: string, threadId: string) {
  return `${PREFIX}${encodeURIComponent(workspace.trim() || "_")}:${encodeURIComponent(threadId || "live")}`;
}

export function readComposerDraft(workspace: string, threadId: string): string {
  if (typeof window === "undefined" || !workspace) return "";
  try {
    return window.localStorage.getItem(safeKey(workspace, threadId)) ?? "";
  } catch {
    return "";
  }
}

export function writeComposerDraft(workspace: string, threadId: string, text: string) {
  if (typeof window === "undefined" || !workspace) return;
  try {
    const key = safeKey(workspace, threadId);
    if (!text) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(key, text);
  } catch {
    /* quota / private mode */
  }
}

export function clearComposerDraft(workspace: string, threadId: string) {
  writeComposerDraft(workspace, threadId, "");
}
