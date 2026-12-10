import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { realpath } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export type WorkspaceMountId = "project" | "download" | "cursormobile";

export type WorkspaceMount = {
  id: WorkspaceMountId;
  label: string;
  absolute: string;
  available: boolean;
};

function linuxProjectRoot() {
  return path.resolve("/root/Project");
}

function linuxDownloadRoot() {
  return path.resolve("/sdcard/Download");
}

function linuxCursorMobileRoot() {
  return path.resolve("/root/cursormobile");
}

function winProjectRoot() {
  return path.join(os.homedir(), "Project");
}

function winDownloadRoot() {
  return path.join(os.homedir(), "Downloads");
}

function winCursorMobileRoot() {
  return path.join(os.homedir(), "cursormobile");
}

export function ensureWorkspaceRoots() {
  const project = process.platform === "win32" ? winProjectRoot() : linuxProjectRoot();
  mkdirSync(project, { recursive: true });
  const cursormobile = process.platform === "win32" ? winCursorMobileRoot() : linuxCursorMobileRoot();
  try {
    mkdirSync(cursormobile, { recursive: true });
  } catch {
    /* may already exist via bind */
  }
  return project;
}

export function workspaceMounts(): WorkspaceMount[] {
  ensureWorkspaceRoots();
  if (process.platform === "win32") {
    const project = winProjectRoot();
    const download = winDownloadRoot();
    const cursormobile = winCursorMobileRoot();
    return [
      { id: "project", label: "Project", absolute: project, available: existsSync(project) },
      {
        id: "cursormobile",
        label: "cursormobile",
        absolute: cursormobile,
        available: existsSync(cursormobile),
      },
      { id: "download", label: "Download", absolute: download, available: existsSync(download) },
    ];
  }
  const project = linuxProjectRoot();
  const download = linuxDownloadRoot();
  const cursormobile = linuxCursorMobileRoot();
  return [
    { id: "project", label: "Project", absolute: project, available: existsSync(project) },
    {
      id: "cursormobile",
      label: "cursormobile",
      absolute: cursormobile,
      available: existsSync(cursormobile),
    },
    { id: "download", label: "Download", absolute: download, available: existsSync(download) },
  ];
}

export function normalizeFsPath(input: string) {
  return path.resolve(input).replace(/\\/g, "/");
}

function resolveExisting(dir: string) {
  try {
    if (!existsSync(dir)) return path.resolve(dir);
    return realpathSync(dir);
  } catch {
    return path.resolve(dir);
  }
}

/** Prefer /root/cursormobile over the Project bind alias when they are the same tree. */
export function canonicalLocalWorkspacePath(input: string) {
  const resolved = path.resolve(input);
  const preferred = process.platform === "win32" ? winCursorMobileRoot() : linuxCursorMobileRoot();
  const nested =
    process.platform === "win32"
      ? path.join(winProjectRoot(), "cursormobile")
      : path.join(linuxProjectRoot(), "cursormobile");
  try {
    if (existsSync(preferred) && existsSync(resolved)) {
      if (realpathSync(resolved) === realpathSync(preferred)) return preferred;
    }
  } catch {
    /* fall through */
  }
  if (normalizeFsPath(resolved) === normalizeFsPath(nested)) return preferred;
  if (normalizeFsPath(resolved) === normalizeFsPath(preferred)) return preferred;
  return resolved;
}

/** Paths that should count as the same workspace for threads/host filtering. */
export function workspacePathAliases(input: string) {
  const canonical = canonicalLocalWorkspacePath(input);
  const preferred = process.platform === "win32" ? winCursorMobileRoot() : linuxCursorMobileRoot();
  const nested =
    process.platform === "win32"
      ? path.join(winProjectRoot(), "cursormobile")
      : path.join(linuxProjectRoot(), "cursormobile");
  const norm = (value: string) => normalizeFsPath(value).replace(/\/+$/, "").toLowerCase();
  const out = new Set<string>([norm(input), norm(canonical)]);
  if (norm(canonical) === norm(preferred) || norm(input) === norm(nested) || norm(input) === norm(preferred)) {
    out.add(norm(preferred));
    out.add(norm(nested));
  }
  return [...out];
}

export function findMountForPath(candidate: string) {
  const mounts = workspaceMounts();
  const candReal = normalizeFsPath(resolveExisting(candidate));
  // Prefer the most specific mount (cursormobile over Project when nested/bind).
  const ranked = [...mounts].sort((a, b) => b.absolute.length - a.absolute.length);
  for (const mount of ranked) {
    if (!mount.available) continue;
    const rootReal = normalizeFsPath(resolveExisting(mount.absolute));
    if (candReal === rootReal || candReal.startsWith(`${rootReal}/`)) return mount;
  }
  return null;
}

export async function assertAllowedWorkspacePath(input: string) {
  ensureWorkspaceRoots();
  const resolved = path.resolve(input);
  if (!existsSync(resolved)) throw new Error("Шлях не існує");
  let real = resolved;
  try {
    real = await realpath(resolved);
  } catch {
    real = resolved;
  }
  const mount = findMountForPath(real);
  if (!mount) {
    throw new Error("Дозволені лише Project, cursormobile і Download");
  }
  return { absolute: real, mount };
}

export function virtualRootListing() {
  const mounts = workspaceMounts();
  return {
    path: "",
    absolute: "",
    parent: null as string | null,
    name: "/",
    atVirtualRoot: true as const,
    crumbs: [{ label: "/", path: "" }],
    items: mounts.map((mount) => ({
      name: mount.label,
      kind: "dir" as const,
      absolute: mount.absolute,
      available: mount.available,
      mountId: mount.id,
    })),
  };
}

export function crumbsForPath(absolute: string) {
  const mount = findMountForPath(absolute);
  if (!mount) return [{ label: "/", path: "" }];
  const rootReal = normalizeFsPath(resolveExisting(mount.absolute));
  const absNorm = normalizeFsPath(resolveExisting(absolute));
  const crumbs = [
    { label: "/", path: "" },
    { label: mount.label, path: mount.absolute },
  ];
  if (absNorm === rootReal) return crumbs;
  const rel = absNorm.slice(rootReal.length).replace(/^\//, "");
  if (!rel) return crumbs;
  const parts = rel.split("/").filter(Boolean);
  let cursor = rootReal;
  for (const part of parts) {
    cursor = path.join(cursor, part);
    crumbs.push({ label: part, path: cursor });
  }
  return crumbs;
}

export function parentWithinSandbox(absolute: string) {
  const mount = findMountForPath(absolute);
  if (!mount) return "";
  const rootReal = normalizeFsPath(resolveExisting(mount.absolute));
  const absNorm = normalizeFsPath(resolveExisting(absolute));
  if (absNorm === rootReal) return "";
  const parent = path.dirname(absNorm);
  if (!(parent === rootReal || parent.startsWith(`${rootReal}/`))) return "";
  return parent;
}

export function defaultWorkspaceSuggestion() {
  ensureWorkspaceRoots();
  return process.platform === "win32" ? winProjectRoot() : linuxProjectRoot();
}

/** Hide the nested Project/cursormobile bind when cursormobile is a top-level mount. */
export function shouldHideBrowseEntry(parentAbsolute: string, entryName: string) {
  if (entryName !== "cursormobile") return false;
  const project = process.platform === "win32" ? winProjectRoot() : linuxProjectRoot();
  const parentNorm = normalizeFsPath(resolveExisting(parentAbsolute));
  const projectNorm = normalizeFsPath(resolveExisting(project));
  if (parentNorm !== projectNorm) return false;
  return workspaceMounts().some((mount) => mount.id === "cursormobile" && mount.available);
}
