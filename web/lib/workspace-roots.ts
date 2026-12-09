import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { realpath } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export type WorkspaceMount = {
  id: "project" | "download";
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

function winProjectRoot() {
  return path.join(os.homedir(), "Project");
}

function winDownloadRoot() {
  return path.join(os.homedir(), "Downloads");
}

export function ensureWorkspaceRoots() {
  const project = process.platform === "win32" ? winProjectRoot() : linuxProjectRoot();
  mkdirSync(project, { recursive: true });
  return project;
}

export function workspaceMounts(): WorkspaceMount[] {
  ensureWorkspaceRoots();
  if (process.platform === "win32") {
    const project = winProjectRoot();
    const download = winDownloadRoot();
    return [
      { id: "project", label: "Project", absolute: project, available: existsSync(project) },
      { id: "download", label: "Download", absolute: download, available: existsSync(download) },
    ];
  }
  const project = linuxProjectRoot();
  const download = linuxDownloadRoot();
  return [
    { id: "project", label: "Project", absolute: project, available: existsSync(project) },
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

export function findMountForPath(candidate: string) {
  const mounts = workspaceMounts();
  const candReal = normalizeFsPath(resolveExisting(candidate));
  for (const mount of mounts) {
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
    throw new Error("Дозволені лише Project і Download");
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
