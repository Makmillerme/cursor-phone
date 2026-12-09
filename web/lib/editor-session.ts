/** Client persist for Code tab open editors (per workspace). FAB pos is visit-memory only. */

export type EditorFabPos = {
  /** Offset from container left (px). */
  x: number;
  /** Offset from container top (px). */
  y: number;
};

/** Survives EditorScreen remounts during the current JS visit (not localStorage). */
let visitFabPos: EditorFabPos | null = null;

export function getEditorFabPos(): EditorFabPos | null {
  return visitFabPos;
}

export function setEditorFabPos(pos: EditorFabPos | null) {
  visitFabPos = pos;
}

export type EditorSessionData = {
  paths: string[];
  active: string | null;
  updatedAt: number;
};

const PREFIX = "cursor-mobile:editor-session:";

function safeKey(workspace: string) {
  return `${PREFIX}${encodeURIComponent(workspace.trim() || "_")}`;
}

export function emptyEditorSession(): EditorSessionData {
  return { paths: [], active: null, updatedAt: Date.now() };
}

export function readEditorSession(workspace: string): EditorSessionData {
  if (typeof window === "undefined" || !workspace) return emptyEditorSession();
  try {
    const raw = window.localStorage.getItem(safeKey(workspace));
    if (!raw) return emptyEditorSession();
    const parsed = JSON.parse(raw) as Partial<EditorSessionData>;
    const paths = Array.isArray(parsed.paths)
      ? parsed.paths.filter((item): item is string => typeof item === "string" && item.length > 0)
      : [];
    const active =
      typeof parsed.active === "string" && paths.includes(parsed.active) ? parsed.active : paths[0] ?? null;
    return {
      paths,
      active,
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return emptyEditorSession();
  }
}

export function writeEditorSession(workspace: string, session: EditorSessionData) {
  if (typeof window === "undefined" || !workspace) return;
  try {
    const next: EditorSessionData = {
      paths: session.paths,
      active: session.active && session.paths.includes(session.active) ? session.active : session.paths[0] ?? null,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(safeKey(workspace), JSON.stringify(next));
  } catch {
    /* quota / private mode */
  }
}

export function fileNameOf(path: string) {
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
}
