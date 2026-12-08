export type CachedThread = {
  id: string;
  title: string;
  updatedAt: string;
  prompts: string[];
  messages?: unknown[];
};

export type CachedDirectory = {
  path: string;
  parent: string | null;
  items: { name: string; kind: "dir" | "file" }[];
  absolute: string;
  name: string;
  workspace: string;
};

export type SettingsPayload = {
  auth: { loggedIn: boolean; email: string | null };
  version: string | null;
  label: string | null;
  planUrl: string;
  settings: {
    hiddenModels: string[];
    compactComposer: boolean;
    locale?: string;
    yoloMode?: boolean;
    sandbox?: boolean;
    worktree?: boolean;
  };
};

export type CatalogSnap = {
  models: { id: string; name: string }[];
  variants?: { id: string; family: string }[];
  error?: string;
};

export type GithubSnap = { connected: boolean; user: string | null };

const THREAD_FRESH_MS = 12_000;
const DIR_FRESH_MS = 2_000;
const SETTINGS_FRESH_MS = 15_000;
const CATALOG_FRESH_MS = 60_000;
const INTEGRATIONS_FRESH_MS = 20_000;

let threads: CachedThread[] = [];
let threadsAt = 0;
let threadsReady = false;
let threadInflight: Promise<CachedThread[]> | null = null;
const threadListeners = new Set<(rows: CachedThread[]) => void>();
const hiddenThreadIds = new Set<string>();

const dirs = new Map<string, CachedDirectory>();
const dirAt = new Map<string, number>();
const dirInflight = new Map<string, Promise<CachedDirectory>>();
const dirListeners = new Set<(path: string, directory: CachedDirectory) => void>();

let settings: SettingsPayload | null = null;
let settingsAt = 0;
let settingsInflight: Promise<SettingsPayload> | null = null;
const settingsListeners = new Set<(data: SettingsPayload) => void>();

let catalog: CatalogSnap | null = null;
let catalogAt = 0;
let catalogInflight: Promise<CatalogSnap> | null = null;
const catalogListeners = new Set<(data: CatalogSnap) => void>();

let github: GithubSnap | null = null;
let githubAt = 0;
let githubInflight: Promise<GithubSnap> | null = null;
const githubListeners = new Set<(data: GithubSnap) => void>();

export function peekThreads() {
  return threads;
}

export function peekDir(path: string) {
  return dirs.get(path) ?? null;
}

export function peekSettings() {
  return settings;
}

export function peekCatalog() {
  return catalog;
}

export function peekGithub() {
  return github;
}

export function subscribeThreads(listener: (rows: CachedThread[]) => void) {
  threadListeners.add(listener);
  return () => {
    threadListeners.delete(listener);
  };
}

export function subscribeDir(listener: (path: string, directory: CachedDirectory) => void) {
  dirListeners.add(listener);
  return () => {
    dirListeners.delete(listener);
  };
}

export function subscribeSettings(listener: (data: SettingsPayload) => void) {
  settingsListeners.add(listener);
  return () => {
    settingsListeners.delete(listener);
  };
}

export function subscribeCatalog(listener: (data: CatalogSnap) => void) {
  catalogListeners.add(listener);
  return () => {
    catalogListeners.delete(listener);
  };
}

export function subscribeGithub(listener: (data: GithubSnap) => void) {
  githubListeners.add(listener);
  return () => {
    githubListeners.delete(listener);
  };
}

function emitThreads() {
  for (const listener of threadListeners) listener(threads);
}

function emitDir(path: string, directory: CachedDirectory) {
  for (const listener of dirListeners) listener(path, directory);
}

function emitSettings() {
  if (!settings) return;
  for (const listener of settingsListeners) listener(settings);
}

function emitCatalog() {
  if (!catalog) return;
  for (const listener of catalogListeners) listener(catalog);
}

function emitGithub() {
  if (!github) return;
  for (const listener of githubListeners) listener(github);
}

export async function loadThreads(force = false) {
  if (!force && threadsReady && Date.now() - threadsAt < THREAD_FRESH_MS) return threads;
  if (threadInflight) return threadInflight;
  threadInflight = (async () => {
    const response = await fetch("/api/threads", { cache: "no-store" });
    if (!response.ok) throw new Error("threads");
    const body = (await response.json()) as { threads?: CachedThread[] };
    const rows = Array.isArray(body.threads) ? body.threads : [];
    threads = rows.filter((thread) => !hiddenThreadIds.has(thread.id));
    threadsAt = Date.now();
    threadsReady = true;
    emitThreads();
    return threads;
  })().finally(() => {
    threadInflight = null;
  });
  return threadInflight;
}

export async function loadDir(relativePath: string, force = false) {
  const cached = dirs.get(relativePath);
  const at = dirAt.get(relativePath) ?? 0;
  if (!force && cached && Date.now() - at < DIR_FRESH_MS) return cached;
  if (!force) {
    const pending = dirInflight.get(relativePath);
    if (pending) return pending;
  }
  const run = (async () => {
    const query = `path=${encodeURIComponent(relativePath)}${force ? "&fresh=1" : ""}`;
    const response = await fetch(`/api/files?${query}`, { cache: "no-store" });
    const body = (await response.json()) as CachedDirectory & { error?: string };
    if (!response.ok) throw new Error(body.error || "files");
    dirs.set(relativePath, body);
    dirAt.set(relativePath, Date.now());
    emitDir(relativePath, body);
    return body;
  })();
  dirInflight.set(relativePath, run);
  try {
    return await run;
  } finally {
    if (dirInflight.get(relativePath) === run) dirInflight.delete(relativePath);
  }
}

export async function refreshCachedDirs() {
  const paths = new Set(dirs.keys());
  paths.add("");
  await Promise.all([...paths].map((path) => loadDir(path, true).catch(() => undefined)));
}

function rememberSettings(body: SettingsPayload) {
  settings = body;
  settingsAt = Date.now();
  emitSettings();
  return body;
}

export async function loadSettings(opts?: { cli?: boolean; force?: boolean }) {
  const cli = Boolean(opts?.cli);
  const force = Boolean(opts?.force);
  if (!force && settings && Date.now() - settingsAt < SETTINGS_FRESH_MS) {
    if (cli) {
      void fetch("/api/settings?cli=1", { cache: "no-store" })
        .then((response) => response.json() as Promise<SettingsPayload>)
        .then(rememberSettings)
        .catch(() => undefined);
    }
    return settings;
  }
  if (settingsInflight && !force) return settingsInflight;
  const url = cli ? "/api/settings?cli=1" : "/api/settings";
  settingsInflight = (async () => {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error("settings");
    return rememberSettings((await response.json()) as SettingsPayload);
  })().finally(() => {
    settingsInflight = null;
  });
  return settingsInflight;
}

export async function loadCatalog(force = false) {
  if (!force && catalog && Date.now() - catalogAt < CATALOG_FRESH_MS) return catalog;
  if (catalogInflight) return catalogInflight;
  catalogInflight = (async () => {
    const response = await fetch("/api/catalog", { cache: "no-store" });
    const body = (await response.json()) as {
      models?: { id: string; name: string }[];
      variants?: { id: string; family: string }[];
      error?: string;
    };
    catalog = {
      models: Array.isArray(body.models) ? body.models : [],
      variants: Array.isArray(body.variants) ? body.variants : [],
      error: body.error,
    };
    catalogAt = Date.now();
    emitCatalog();
    return catalog;
  })().finally(() => {
    catalogInflight = null;
  });
  return catalogInflight;
}

export async function loadGithub(force = false) {
  if (!force && github && Date.now() - githubAt < INTEGRATIONS_FRESH_MS) return github;
  if (githubInflight) return githubInflight;
  githubInflight = (async () => {
    const response = await fetch("/api/integrations", { cache: "no-store" });
    const body = (await response.json()) as { github?: GithubSnap };
    github = body.github ?? { connected: false, user: null };
    githubAt = Date.now();
    emitGithub();
    return github;
  })().finally(() => {
    githubInflight = null;
  });
  return githubInflight;
}

export function prefetchSheets() {
  void loadThreads().catch(() => undefined);
  void loadDir("").catch(() => undefined);
  void loadSettings({ cli: true }).catch(() => undefined);
}

export function dropDir(relativePath: string) {
  dirs.delete(relativePath);
  dirAt.delete(relativePath);
}

export function forgetThread(id: string) {
  hiddenThreadIds.add(id);
  patchThreads(threads.filter((thread) => thread.id !== id));
}

export function restoreThread(id: string) {
  hiddenThreadIds.delete(id);
}

export function upsertThread(thread: CachedThread) {
  hiddenThreadIds.delete(thread.id);
  const rest = threads.filter((item) => item.id !== thread.id);
  patchThreads([thread, ...rest]);
}

export function renameCachedThread(from: string, to: string) {
  if (!from || !to || from === to) return;
  hiddenThreadIds.delete(to);
  if (hiddenThreadIds.has(from)) {
    hiddenThreadIds.delete(from);
    hiddenThreadIds.add(to);
  }
  const source = threads.find((thread) => thread.id === from);
  const rest = threads.filter((thread) => thread.id !== from && thread.id !== to);
  if (!source) {
    patchThreads(rest);
    return;
  }
  patchThreads([{ ...source, id: to }, ...rest]);
}

export function patchThreads(next: CachedThread[]) {
  threads = next.filter((thread) => !hiddenThreadIds.has(thread.id));
  threadsAt = Date.now();
  threadsReady = true;
  emitThreads();
}

export function patchSettings(next: SettingsPayload) {
  rememberSettings(next);
}

export function clearSettingsCache() {
  settings = null;
  settingsAt = 0;
}

export function resetSheetData() {
  threads = [];
  threadsAt = 0;
  threadsReady = false;
  hiddenThreadIds.clear();
  dirs.clear();
  dirAt.clear();
  emitThreads();
}
