import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";

import {
  assertAllowedWorkspacePath,
  crumbsForPath,
  findMountForPath,
  parentWithinSandbox,
  shouldHideBrowseEntry,
  virtualRootListing,
  workspaceMounts,
} from "@/lib/workspace-roots";

const SKIP = new Set(["$Recycle.Bin", "System Volume Information", "node_modules", ".next"]);

export function defaultBrowsePath() {
  return "";
}

function cleanEntryName(name: string) {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Вкажи назву");
  if (trimmed === "." || trimmed === "..") throw new Error("Некоректна назва");
  if (/[\\/:*?"<>|\0]/.test(trimmed)) throw new Error("Некоректна назва");
  if (trimmed.startsWith(".")) throw new Error("Назва не може починатись з крапки");
  return trimmed;
}

function isMountRoot(absolute: string) {
  return workspaceMounts().some((mount) => {
    if (!mount.available) return false;
    try {
      return path.resolve(absolute) === path.resolve(mount.absolute);
    } catch {
      return false;
    }
  });
}

export async function browseAbsolute(input: string) {
  const trimmed = input.trim();
  if (!trimmed) {
    return virtualRootListing();
  }

  const { absolute, mount } = await assertAllowedWorkspacePath(trimmed);
  const info = await stat(absolute);
  if (!info.isDirectory()) throw new Error("Це не директорія");
  const real = await realpath(absolute);

  const entries = await readdir(real, { withFileTypes: true });
  const items = entries
    .filter(
      (entry) =>
        entry.isDirectory() &&
        !SKIP.has(entry.name) &&
        !entry.name.startsWith("$") &&
        !entry.name.startsWith(".") &&
        !shouldHideBrowseEntry(real, entry.name),
    )
    .map((entry) => ({
      name: entry.name,
      kind: "dir" as const,
      absolute: path.join(real, entry.name),
      available: true as const,
      mountId: mount.id,
      editable: true as const,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const parent = parentWithinSandbox(real);

  return {
    path: real,
    absolute: real,
    parent: parent === "" ? "" : parent,
    name: path.basename(real) || mount.label,
    atVirtualRoot: false as const,
    crumbs: crumbsForPath(real),
    items,
  };
}

export async function mutateSandbox(
  op: "create-dir" | "rename" | "delete",
  targetPath: string,
  rawName = "",
) {
  const { absolute, mount } = await assertAllowedWorkspacePath(targetPath);

  if (op === "create-dir") {
    const name = cleanEntryName(rawName);
    const next = path.join(absolute, name);
    if (existsSync(next)) throw new Error("Вже існує");
    if (!findMountForPath(next)) throw new Error("Дозволені лише Project, cursormobile і Download");
    mkdirSync(next, { recursive: false });
    return { absolute: next, parent: absolute, name, kind: "dir" as const, mountId: mount.id, op };
  }

  if (isMountRoot(absolute)) {
    throw new Error("Кореневі Project, cursormobile і Download змінювати не можна");
  }

  const parent = path.dirname(absolute);
  if (!findMountForPath(parent)) throw new Error("Дозволені лише Project, cursormobile і Download");

  if (op === "rename") {
    const name = cleanEntryName(rawName);
    const next = path.join(parent, name);
    if (existsSync(next)) throw new Error("Вже існує");
    if (!findMountForPath(next)) throw new Error("Дозволені лише Project, cursormobile і Download");
    renameSync(absolute, next);
    return { absolute: next, parent, name, kind: "dir" as const, mountId: mount.id, op };
  }

  rmSync(absolute, { recursive: true, force: false });
  return {
    absolute,
    parent,
    name: path.basename(absolute),
    kind: "dir" as const,
    mountId: mount.id,
    op,
  };
}

export function pathExists(dir: string) {
  return existsSync(dir);
}
