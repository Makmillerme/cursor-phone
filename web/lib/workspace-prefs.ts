/** Workspace prefs: last thread / mode / model — localStorage cache + Prisma Meta SoT. */

import { canonicalWorkspace } from "@/lib/composer-draft";

export type LastModelPrefs = {
  model?: string;
  reasoning_effort?: string;
  fast?: string;
};

export type WorkspacePrefs = {
  lastThreadId: string;
  lastModeId: string;
  lastModel: LastModelPrefs;
};

const THREAD_PREFIX = "cursor-mobile:last-thread:";
const MODEL_PREFIX = "cursor-mobile:last-model:";
const MODE_PREFIX = "cursor-mobile:last-mode:";

function threadKey(workspace: string) {
  return `${THREAD_PREFIX}${canonicalWorkspace(workspace)}`;
}
function modelKey(workspace: string) {
  return `${MODEL_PREFIX}${canonicalWorkspace(workspace)}`;
}
function modeKey(workspace: string) {
  return `${MODE_PREFIX}${canonicalWorkspace(workspace)}`;
}

export function readLastModelPrefsLocal(workspace: string): LastModelPrefs {
  if (typeof window === "undefined" || !workspace) return {};
  try {
    const raw = localStorage.getItem(modelKey(workspace));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as LastModelPrefs;
    return {
      model: typeof parsed.model === "string" ? parsed.model : undefined,
      reasoning_effort:
        typeof parsed.reasoning_effort === "string" ? parsed.reasoning_effort : undefined,
      fast: typeof parsed.fast === "string" ? parsed.fast : undefined,
    };
  } catch {
    return {};
  }
}

export function writeLastModelPrefsLocal(workspace: string, config: Record<string, string>) {
  if (typeof window === "undefined" || !workspace) return;
  const payload: LastModelPrefs = {};
  if (config.model) payload.model = config.model;
  if (config.reasoning_effort) payload.reasoning_effort = config.reasoning_effort;
  if (config.fast) payload.fast = config.fast;
  if (!payload.model) return;
  try {
    localStorage.setItem(modelKey(workspace), JSON.stringify(payload));
  } catch {
    /* quota */
  }
}

export function readLastThreadIdLocal(workspace: string) {
  if (typeof window === "undefined" || !workspace) return null;
  try {
    return localStorage.getItem(threadKey(workspace));
  } catch {
    return null;
  }
}

export function writeLastThreadIdLocal(workspace: string, id: string) {
  if (typeof window === "undefined" || !workspace || !id) return;
  try {
    localStorage.setItem(threadKey(workspace), id);
  } catch {
    /* quota */
  }
}

export function readLastModeIdLocal(workspace: string) {
  if (typeof window === "undefined" || !workspace) return "";
  try {
    return localStorage.getItem(modeKey(workspace)) || "";
  } catch {
    return "";
  }
}

export function writeLastModeIdLocal(workspace: string, modeId: string) {
  if (typeof window === "undefined" || !workspace || !modeId) return;
  try {
    localStorage.setItem(modeKey(workspace), modeId);
  } catch {
    /* quota */
  }
}

let prefsTimer: ReturnType<typeof setTimeout> | null = null;
let prefsPending: {
  lastThreadId?: string;
  lastModeId?: string;
  lastModel?: LastModelPrefs;
  threadId?: string;
  modeId?: string;
  config?: Record<string, string>;
} | null = null;

function queuePrefsSync(patch: NonNullable<typeof prefsPending>) {
  prefsPending = { ...(prefsPending ?? {}), ...patch };
  if (prefsTimer) clearTimeout(prefsTimer);
  prefsTimer = setTimeout(() => {
    const body = prefsPending;
    prefsPending = null;
    prefsTimer = null;
    if (!body || typeof window === "undefined") return;
    void fetch("/api/workspace-prefs", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => undefined);
  }, 350);
}

/** Flush pending prefs immediately (leave/unload). */
export function flushWorkspacePrefsSync() {
  if (prefsTimer) {
    clearTimeout(prefsTimer);
    prefsTimer = null;
  }
  const body = prefsPending;
  prefsPending = null;
  if (!body || typeof window === "undefined") return;
  void fetch("/api/workspace-prefs", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => undefined);
}

export function persistLastThreadId(workspace: string, id: string) {
  writeLastThreadIdLocal(workspace, id);
  queuePrefsSync({ lastThreadId: id, threadId: id });
}

export function persistLastModeId(workspace: string, modeId: string, threadId?: string) {
  writeLastModeIdLocal(workspace, modeId);
  queuePrefsSync({
    lastModeId: modeId,
    ...(threadId ? { threadId, modeId } : {}),
  });
}

export function persistLastModelPrefs(
  workspace: string,
  config: Record<string, string>,
  threadId?: string,
) {
  writeLastModelPrefsLocal(workspace, config);
  const lastModel: LastModelPrefs = {
    model: config.model,
    reasoning_effort: config.reasoning_effort,
    fast: config.fast,
  };
  queuePrefsSync({
    lastModel,
    ...(threadId
      ? {
          threadId,
          config: {
            ...(config.model ? { model: config.model } : {}),
            ...(config.reasoning_effort ? { reasoning_effort: config.reasoning_effort } : {}),
            ...(config.fast ? { fast: config.fast } : {}),
          },
        }
      : {}),
  });
}

/** Prefer DB prefs; seed LS cache. Falls back to local when API fails. */
export async function hydrateWorkspacePrefs(workspace: string): Promise<WorkspacePrefs> {
  const local: WorkspacePrefs = {
    lastThreadId: readLastThreadIdLocal(workspace) || "",
    lastModeId: readLastModeIdLocal(workspace),
    lastModel: readLastModelPrefsLocal(workspace),
  };
  if (typeof window === "undefined" || !workspace) return local;
  try {
    const response = await fetch("/api/workspace-prefs", { cache: "no-store" });
    if (!response.ok) return local;
    const body = (await response.json()) as Partial<WorkspacePrefs>;
    const lastThreadId =
      typeof body.lastThreadId === "string" && body.lastThreadId
        ? body.lastThreadId
        : local.lastThreadId;
    const lastModeId =
      typeof body.lastModeId === "string" && body.lastModeId ? body.lastModeId : local.lastModeId;
    const remoteModel =
      body.lastModel && typeof body.lastModel === "object" ? body.lastModel : {};
    const lastModel: LastModelPrefs = {
      model:
        typeof remoteModel.model === "string" && remoteModel.model
          ? remoteModel.model
          : local.lastModel.model,
      reasoning_effort:
        typeof remoteModel.reasoning_effort === "string"
          ? remoteModel.reasoning_effort
          : local.lastModel.reasoning_effort,
      fast:
        typeof remoteModel.fast === "string" ? remoteModel.fast : local.lastModel.fast,
    };
    if (lastThreadId) writeLastThreadIdLocal(workspace, lastThreadId);
    if (lastModeId) writeLastModeIdLocal(workspace, lastModeId);
    if (lastModel.model) {
      writeLastModelPrefsLocal(workspace, {
        model: lastModel.model,
        ...(lastModel.reasoning_effort
          ? { reasoning_effort: lastModel.reasoning_effort }
          : {}),
        ...(lastModel.fast ? { fast: lastModel.fast } : {}),
      });
    }
    // Seed DB from LS when Meta empty (first migrate).
    if (
      (!body.lastThreadId && local.lastThreadId) ||
      (!body.lastModeId && local.lastModeId) ||
      (!(body.lastModel && body.lastModel.model) && local.lastModel.model)
    ) {
      queuePrefsSync({
        ...(local.lastThreadId ? { lastThreadId: local.lastThreadId } : {}),
        ...(local.lastModeId ? { lastModeId: local.lastModeId } : {}),
        ...(local.lastModel.model ? { lastModel: local.lastModel } : {}),
      });
    }
    return { lastThreadId, lastModeId, lastModel };
  } catch {
    return local;
  }
}
