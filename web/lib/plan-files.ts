import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import {
  isPlanMarkdownPath,
  parsePlanMarkdown,
  type ParsedPlanFile,
  type PlanTodoInput,
} from "@/lib/plan-parse";
import { cursorHome, requireWorkspace } from "@/lib/runtime-config";

export type { ParsedPlanFile, PlanTodoInput } from "@/lib/plan-parse";
export { extractPlanPathFromText, isPlanMarkdownPath, parsePlanMarkdown } from "@/lib/plan-parse";

function slugify(value: string) {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "plan";
}

/** CLI CreatePlan output lives under ~/.cursor/plans (CURSOR_HOME/plans). */
export function cursorPlansDir() {
  return path.resolve(path.join(cursorHome(), "plans"));
}

/** Resolve a path that is allowed for plan files (workspace .cursor/plans or CURSOR_HOME/plans). */
export function resolveAllowedPlanPath(input: string): { absolute: string; openPath: string } | null {
  const cleaned = input.replaceAll("\0", "").replaceAll("\\", "/").trim();
  if (!cleaned || !isPlanMarkdownPath(cleaned)) return null;
  const absolute = path.resolve(cleaned);
  const plansRoot = cursorPlansDir();
  if (absolute === plansRoot || absolute.startsWith(`${plansRoot}${path.sep}`)) {
    return { absolute, openPath: absolute };
  }
  try {
    const workspace = requireWorkspace();
    const wsPlans = path.resolve(workspace, ".cursor", "plans");
    if (absolute === wsPlans || absolute.startsWith(`${wsPlans}${path.sep}`)) {
      const relative = path.relative(workspace, absolute).split(path.sep).join("/");
      return { absolute, openPath: relative };
    }
    const asRel = path.resolve(workspace, cleaned.replace(/^\/+/, ""));
    if (asRel === wsPlans || asRel.startsWith(`${wsPlans}${path.sep}`)) {
      const relative = path.relative(workspace, asRel).split(path.sep).join("/");
      return { absolute: asRel, openPath: relative };
    }
  } catch {
    /* no workspace */
  }
  return null;
}

export function readPlanFileFromDisk(
  input: string,
): (ParsedPlanFile & { absolute: string; openPath: string }) | null {
  const resolved = resolveAllowedPlanPath(input);
  if (!resolved) return null;
  try {
    const raw = readFileSync(resolved.absolute, "utf8");
    return { ...parsePlanMarkdown(raw), absolute: resolved.absolute, openPath: resolved.openPath };
  } catch {
    return null;
  }
}

export function saveWorkspacePlan(input: {
  name?: string;
  overview?: string;
  plan: string;
  todos: PlanTodoInput[];
}) {
  const workspace = requireWorkspace();
  const dir = path.join(workspace, ".cursor", "plans");
  mkdirSync(dir, { recursive: true });
  const short = crypto.randomUUID().slice(0, 8);
  const base = `${slugify(input.name || "plan")}_${short}.plan.md`;
  const file = path.join(dir, base);
  const todosYaml = input.todos
    .map(
      (todo) =>
        `  - id: ${JSON.stringify(todo.id)}\n    content: ${JSON.stringify(todo.content)}\n    status: ${JSON.stringify(todo.status)}`,
    )
    .join("\n");
  const body = [
    "---",
    `name: ${JSON.stringify(input.name || "Plan")}`,
    `overview: ${JSON.stringify(input.overview || "")}`,
    "todos:",
    todosYaml || "  []",
    "isProject: true",
    "---",
    "",
    input.plan.trim(),
    "",
  ].join("\n");
  writeFileSync(file, body, "utf8");
  const relative = path.relative(workspace, file).split(path.sep).join("/");
  return { path: file, relative, planUri: pathToFileURL(file).href };
}
