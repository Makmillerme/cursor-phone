import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { getWorkspaceTarget } from "@/lib/workspace-target";
import type { GitDecorKind, GitStatusMap } from "@/lib/git-status-types";

export type { GitDecorKind, GitStatusMap } from "@/lib/git-status-types";

const execFileAsync = promisify(execFile);

function kindFromCode(xy: string): GitDecorKind | null {
  if (xy === "??" || xy === "!!") return "untracked";
  if (xy.includes("U") || xy === "AA" || xy === "DD") return "conflict";
  const x = xy[0] ?? " ";
  const y = xy[1] ?? " ";
  if (y === "M" || x === "M") return "modified";
  if (y === "D" || x === "D") return "deleted";
  if (x === "A" || y === "A") return "added";
  if (x === "R" || y === "R" || x === "C" || y === "C") return "renamed";
  if (xy.trim() === "") return null;
  return "modified";
}

function normalizeRel(p: string) {
  return p.replaceAll("\\", "/").replace(/^\.\//, "").replace(/^\/+/, "");
}

/** Parse `git status --porcelain=v1 -uall` into relative-path → kind. */
export function parsePorcelain(stdout: string): GitStatusMap {
  const out: GitStatusMap = {};
  for (const line of stdout.split("\n")) {
    if (line.length < 3) continue;
    const xy = line.slice(0, 2);
    let rest = line.slice(3);
    const arrow = rest.indexOf(" -> ");
    if (arrow >= 0) rest = rest.slice(arrow + 4);
    const rel = normalizeRel(rest.trim());
    if (!rel) continue;
    const kind = kindFromCode(xy);
    if (!kind) continue;
    out[rel] = kind;
  }
  return out;
}

/** Mark ancestor folders dirty with the strongest child kind. */
export function bubbleFolderStatus(files: GitStatusMap): GitStatusMap {
  const out: GitStatusMap = { ...files };
  const rank = (k: GitDecorKind) =>
    k === "conflict" ? 5 : k === "deleted" ? 4 : k === "modified" ? 3 : k === "renamed" || k === "added" ? 2 : 1;

  for (const rel of Object.keys(files)) {
    const kind = files[rel];
    const parts = rel.split("/");
    for (let i = 1; i < parts.length; i++) {
      const folder = parts.slice(0, i).join("/");
      const prev = out[folder];
      if (!prev || rank(kind) > rank(prev)) out[folder] = kind;
    }
  }
  return out;
}

export async function readGitStatusMap(): Promise<{ ok: boolean; files: GitStatusMap; error?: string }> {
  const target = getWorkspaceTarget();
  if (!target) return { ok: false, files: {}, error: "no-workspace" };
  if (target.kind !== "local") {
    return { ok: true, files: {} };
  }
  const cwd = target.path;
  try {
    const { stdout } = await execFileAsync(
      "git",
      ["status", "--porcelain=v1", "-uall", "--ignore-submodules=dirty"],
      { cwd, maxBuffer: 4 * 1024 * 1024, timeout: 8000 },
    );
    const files = bubbleFolderStatus(parsePorcelain(stdout));
    return { ok: true, files };
  } catch (error) {
    const message = error instanceof Error ? error.message : "git-status-failed";
    if (/not a git repository/i.test(message)) return { ok: true, files: {} };
    return { ok: false, files: {}, error: message };
  }
}
