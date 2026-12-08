import { existsSync } from "node:fs";
import { readdir, realpath, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const SKIP = new Set(["$Recycle.Bin", "System Volume Information", "node_modules", ".next"]);

function windowsDrives() {
  const drives: string[] = [];
  for (let code = 65; code <= 90; code += 1) {
    const letter = String.fromCharCode(code);
    const root = `${letter}:\\`;
    if (existsSync(root)) drives.push(root);
  }
  return drives;
}

export function defaultBrowsePath() {
  if (process.platform === "win32") return os.homedir();
  return os.homedir() || "/";
}

export async function browseAbsolute(input: string) {
  const trimmed = input.trim();
  let absolute: string;

  if (!trimmed) {
    if (process.platform === "win32") {
      const drives = windowsDrives();
      return {
        path: "",
        absolute: "",
        parent: null as string | null,
        name: "Диски",
        items: drives.map((drive) => ({
          name: drive.replace(/\\$/, ""),
          kind: "dir" as const,
          absolute: drive,
        })),
      };
    }
    absolute = "/";
  } else {
    absolute = path.resolve(trimmed);
  }

  const info = await stat(absolute);
  if (!info.isDirectory()) throw new Error("Це не директорія");
  const real = await realpath(absolute);

  const entries = await readdir(real, { withFileTypes: true });
  const items = entries
    .filter((entry) => entry.isDirectory() && !SKIP.has(entry.name) && !entry.name.startsWith("$"))
    .map((entry) => ({
      name: entry.name,
      kind: "dir" as const,
      absolute: path.join(real, entry.name),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const parentDir = path.dirname(real);
  const atRoot =
    process.platform === "win32"
      ? /^[a-zA-Z]:[\\/]?$/.test(real) || parentDir === real
      : real === "/";
  const parent = atRoot ? (process.platform === "win32" ? "" : null) : parentDir;

  return {
    path: real,
    absolute: real,
    parent,
    name: path.basename(real) || real,
    items,
  };
}
