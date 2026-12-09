/** Persist file-explorer expanded folders per workspace (localStorage). */

const PREFIX = "cursor-mobile:explorer-expanded:";

function safeKey(workspace: string) {
  return `${PREFIX}${encodeURIComponent(workspace.trim() || "_")}`;
}

export function readExpandedFolders(workspace: string): string[] {
  if (typeof window === "undefined" || !workspace) return [];
  try {
    const raw = window.localStorage.getItem(safeKey(workspace));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

export function writeExpandedFolders(workspace: string, paths: string[]) {
  if (typeof window === "undefined" || !workspace) return;
  try {
    const unique = [...new Set(paths.filter((item) => typeof item === "string"))];
    window.localStorage.setItem(safeKey(workspace), JSON.stringify(unique));
  } catch {
    /* quota / private mode */
  }
}
