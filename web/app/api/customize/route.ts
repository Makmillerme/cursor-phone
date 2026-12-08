import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import { cursorHome, requireWorkspace } from "@/lib/runtime-config";
import { invalidateSlashCatalog } from "@/lib/slash-catalog";

type Kind = "rules" | "commands" | "skills" | "scripts" | "plans";

function rulesDirs() {
  const workspace = requireWorkspace();
  return [
    path.join(workspace, ".cursor", "rules"),
    path.join(cursorHome(), "rules"),
  ];
}

function commandDirs() {
  const workspace = requireWorkspace();
  return [
    path.join(workspace, ".cursor", "commands"),
    path.join(cursorHome(), "commands"),
  ];
}

function skillDirs() {
  const workspace = requireWorkspace();
  return [
    path.join(workspace, ".cursor", "skills"),
    path.join(cursorHome(), "skills"),
  ];
}

function scriptsDir() {
  return path.join(requireWorkspace(), ".cursor", "scripts");
}

function plansDir() {
  return path.join(requireWorkspace(), ".cursor", "plans");
}

function scopeOf(dir: string) {
  return dir.includes(`${path.sep}.cursor${path.sep}`) ? "project" : "user";
}

function listMarkdown(dirs: string[]) {
  const out: { name: string; path: string; scope: string }[] = [];
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    const scope = scopeOf(dir);
    for (const name of readdirSync(dir)) {
      if (!/\.(md|mdc)$/i.test(name)) continue;
      out.push({ name, path: path.join(dir, name), scope });
    }
  }
  const workspace = requireWorkspace();
  const agents = path.join(workspace, "AGENTS.md");
  if (existsSync(agents)) out.unshift({ name: "AGENTS.md", path: agents, scope: "project" });
  return out;
}

function listSkills(dirs: string[]) {
  const out: { name: string; path: string; scope: string }[] = [];
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    const scope = scopeOf(dir);
    for (const name of readdirSync(dir)) {
      const skillPath = path.join(dir, name, "SKILL.md");
      if (!existsSync(skillPath)) continue;
      out.push({ name, path: skillPath, scope });
    }
  }
  return out;
}

function listScripts() {
  const workspace = requireWorkspace();
  const dir = scriptsDir();
  if (!existsSync(dir)) return [] as { name: string; path: string; scope: string }[];
  const out: { name: string; path: string; scope: string }[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    try {
      if (!statSync(full).isFile()) continue;
    } catch {
      continue;
    }
    const rel = path.relative(workspace, full).split(path.sep).join("/");
    out.push({ name, path: rel, scope: "project" });
  }
  return out;
}

function listPlans() {
  const workspace = requireWorkspace();
  const dir = plansDir();
  if (!existsSync(dir)) return [] as { name: string; path: string; scope: string }[];
  const out: { name: string; path: string; scope: string }[] = [];
  for (const name of readdirSync(dir)) {
    if (!/\.plan\.md$/i.test(name) && !/\.md$/i.test(name)) continue;
    const full = path.join(dir, name);
    try {
      if (!statSync(full).isFile()) continue;
    } catch {
      continue;
    }
    const rel = path.relative(workspace, full).split(path.sep).join("/");
    out.push({ name, path: rel, scope: "project" });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function allowedRoots() {
  return [...rulesDirs(), ...commandDirs(), ...skillDirs(), scriptsDir(), plansDir()];
}

function isAllowedPath(resolved: string) {
  const workspace = requireWorkspace();
  const agents = path.resolve(workspace, "AGENTS.md");
  if (resolved === agents) return true;
  return allowedRoots().some((dir) => {
    const root = path.resolve(dir);
    return resolved === root || resolved.startsWith(`${root}${path.sep}`);
  });
}

function sanitizeSlug(raw: string) {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  if (!slug || !/^[a-z0-9][a-z0-9_-]*$/.test(slug)) {
    throw new Error("Некоректна назва");
  }
  return slug;
}

function defaultContent(kind: "rules" | "commands" | "skills", slug: string) {
  if (kind === "rules") {
    return `---\ndescription: ${slug}\nalwaysApply: true\n---\n\n# ${slug}\n\n`;
  }
  if (kind === "commands") {
    return `---\ndescription: ${slug}\n---\n\n# ${slug}\n\n`;
  }
  return `---\nname: ${slug}\ndescription: ${slug}\n---\n\n# ${slug}\n\n`;
}

function createPath(kind: "rules" | "commands" | "skills", slug: string) {
  const workspace = requireWorkspace();
  if (kind === "rules") return path.join(workspace, ".cursor", "rules", `${slug}.mdc`);
  if (kind === "commands") return path.join(workspace, ".cursor", "commands", `${slug}.md`);
  return path.join(workspace, ".cursor", "skills", slug, "SKILL.md");
}

export async function GET(request: Request) {
  const kind = (new URL(request.url).searchParams.get("kind") || "rules") as Kind;
  try {
    let rows: { name: string; path: string; scope: string }[] = [];
    if (kind === "commands") rows = listMarkdown(commandDirs());
    else if (kind === "skills") rows = listSkills(skillDirs());
    else if (kind === "scripts") rows = listScripts();
    else if (kind === "plans") rows = listPlans();
    else rows = listMarkdown(rulesDirs());
    return Response.json({ items: rows });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function POST(request: Request) {
  let body: {
    path?: unknown;
    content?: unknown;
    op?: unknown;
    kind?: unknown;
    name?: unknown;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Некоректне тіло" }, { status: 400 });
  }

  try {
    if (body.op === "create") {
      const kind = body.kind;
      if (kind !== "rules" && kind !== "commands" && kind !== "skills") {
        return Response.json({ error: "Невідомий тип" }, { status: 400 });
      }
      const slug = sanitizeSlug(typeof body.name === "string" ? body.name : "");
      const target = path.resolve(createPath(kind, slug));
      if (existsSync(target)) {
        return Response.json({ error: "Файл уже існує" }, { status: 409 });
      }
      const content =
        typeof body.content === "string" && body.content.length > 0
          ? body.content
          : defaultContent(kind, slug);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, content, "utf8");
      invalidateSlashCatalog();
      return Response.json({ ok: true, path: target, content });
    }

    const file = typeof body.path === "string" ? body.path : "";
    const content = typeof body.content === "string" ? body.content : "";
    if (!file) return Response.json({ error: "Немає шляху" }, { status: 400 });
    const resolved = path.resolve(file);
    if (!isAllowedPath(resolved)) {
      return Response.json({ error: "Шлях поза .cursor" }, { status: 403 });
    }
    mkdirSync(path.dirname(resolved), { recursive: true });
    writeFileSync(resolved, content, "utf8");
    invalidateSlashCatalog();
    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  let body: { path?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Некоректне тіло" }, { status: 400 });
  }
  const file = typeof body.path === "string" ? body.path : "";
  if (!file || !existsSync(file)) return Response.json({ error: "Немає файлу" }, { status: 404 });
  try {
    const resolved = path.resolve(file);
    if (!isAllowedPath(resolved)) {
      return Response.json({ error: "Шлях поза .cursor" }, { status: 403 });
    }
    return Response.json({ path: file, content: readFileSync(file, "utf8") });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: message }, { status: 500 });
  }
}
