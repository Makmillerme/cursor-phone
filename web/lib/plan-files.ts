import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { requireWorkspace } from "@/lib/runtime-config";

export type PlanTodoInput = { id: string; content: string; status: string };

function slugify(value: string) {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "plan";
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
  return { path: file, planUri: pathToFileURL(file).href };
}
