import { readdir, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";

export const WORKSPACE = "/root";

const SKIP = new Set(["node_modules", ".next"]);

export async function resolveWorkspace(input: string) {
  const cleaned = input.replaceAll("\0", "").replaceAll("\\", "/");
  const absolute = path.resolve(WORKSPACE, cleaned.replace(/^\/+/, ""));
  const relative = path.relative(WORKSPACE, absolute);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Поза робочою директорією");
  }
  const real = await realpath(absolute);
  const realRelative = path.relative(WORKSPACE, real);
  if (realRelative.startsWith("..") || path.isAbsolute(realRelative)) {
    throw new Error("Поза робочою директорією");
  }
  return { absolute: real, relative: realRelative === "" ? "" : realRelative };
}

export async function listDirectory(relativePath: string) {
  const target = await resolveWorkspace(relativePath);
  const info = await stat(target.absolute);
  if (!info.isDirectory()) {
    throw new Error("Це не директорія");
  }
  const entries = await readdir(target.absolute, { withFileTypes: true });
  const items = entries
    .filter((entry) => !SKIP.has(entry.name))
    .map((entry) => ({
      name: entry.name,
      kind: entry.isDirectory() ? ("dir" as const) : ("file" as const),
    }))
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  const parent = target.relative.includes("/")
    ? path.posix.dirname(target.relative)
    : target.relative
      ? ""
      : null;
  return { path: target.relative, parent, items };
}

export async function readWorkspaceFile(relativePath: string) {
  const target = await resolveWorkspace(relativePath);
  const info = await stat(target.absolute);
  if (!info.isFile()) throw new Error("Це не файл");
  if (info.size > 200_000) {
    return { path: target.relative, text: "Файл завеликий для перегляду.", truncated: true };
  }
  const raw = await readFile(target.absolute);
  if (raw.includes(0)) {
    return { path: target.relative, text: "Двійковий файл.", truncated: false };
  }
  const text = raw.toString("utf8");
  const limit = 24_000;
  return {
    path: target.relative,
    text: text.length > limit ? `${text.slice(0, limit)}\n…` : text,
    truncated: text.length > limit,
  };
}
