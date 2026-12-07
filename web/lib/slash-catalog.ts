import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import type { SessionCommand } from "@/lib/chat-record";

const SKILL_ROOTS: { dir: string; source: "cursor" | "grok" }[] = [
  { dir: "/root/.cursor/skills", source: "cursor" },
  { dir: "/root/.cursor/skills-cursor", source: "cursor" },
  { dir: "/root/cursor-phone/.cursor/skills", source: "cursor" },
  { dir: "/root/.grok/skills", source: "grok" },
  { dir: "/root/.grok/managed-skills", source: "grok" },
  { dir: "/root/.grok/bundled/skills", source: "grok" },
  { dir: "/root/cursor-phone/.grok/skills", source: "grok" },
];

const COMMAND_ROOTS = [
  "/root/.cursor/commands",
  "/root/cursor-phone/.cursor/commands",
];

const NAME = /^[A-Za-z0-9_.:-]{1,64}$/;

function field(front: string, key: string) {
  const folded = front.match(new RegExp(`^${key}:\\s*[>|]-?\\s*$`, "m"));
  if (folded && folded.index != null) {
    const lines: string[] = [];
    const rest = front.slice(folded.index + folded[0].length).split("\n");
    for (const line of rest) {
      if (!line.startsWith("  ") && !line.startsWith("\t")) break;
      lines.push(line.trim());
    }
    return lines.join(" ").trim();
  }
  const plain = front.match(new RegExp(`^${key}:\\s*(.*)$`, "m"));
  if (!plain) return "";
  return plain[1].trim().replace(/^["']|["']$/g, "");
}

function frontmatter(text: string) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return match ? match[1] : "";
}

function clean(value: string, limit: number) {
  return value.replace(/\s+/g, " ").trim().slice(0, limit);
}

function push(
  rows: SessionCommand[],
  seen: Set<string>,
  row: { name: string; description: string; hint: string; source: string; path: string },
) {
  const name = row.name.replace(/^\//, "").trim();
  if (!NAME.test(name) || seen.has(name)) return;
  seen.add(name);
  rows.push({
    id: `${row.source}:${name}`,
    name,
    description: clean(row.description, 180),
    hint: clean(row.hint, 80),
    source: row.source,
    ...(row.path ? { path: row.path } : {}),
  });
}

async function readSkills(rows: SessionCommand[], seen: Set<string>) {
  for (const root of SKILL_ROOTS) {
    let names: string[] = [];
    try {
      names = await readdir(/* turbopackIgnore: true */ root.dir);
    } catch {
      continue;
    }
    for (const name of names) {
      const file = path.join(root.dir, name, "SKILL.md");
      if (file.includes(`${path.sep}runtime${path.sep}`)) continue;
      let text = "";
      try {
        text = await readFile(/* turbopackIgnore: true */ file, "utf8");
      } catch {
        continue;
      }
      const front = frontmatter(text);
      if (/^user-invocable:\s*false\s*$/m.test(front)) continue;
      const skillName = field(front, "name") || name;
      push(rows, seen, {
        name: skillName,
        description: field(front, "description"),
        hint: field(front, "argument-hint"),
        source: root.source,
        path: file,
      });
    }
  }
}

async function readCommands(rows: SessionCommand[], seen: Set<string>) {
  for (const dir of COMMAND_ROOTS) {
    let names: string[] = [];
    try {
      names = await readdir(/* turbopackIgnore: true */ dir);
    } catch {
      continue;
    }
    for (const fileName of names) {
      if (!fileName.endsWith(".md") || fileName.toLowerCase() === "readme.md") continue;
      const file = path.join(/* turbopackIgnore: true */ dir, fileName);
      let text = "";
      try {
        text = await readFile(/* turbopackIgnore: true */ file, "utf8");
      } catch {
        continue;
      }
      const front = frontmatter(text);
      if (front && /^user-invocable:\s*false\s*$/m.test(front)) continue;
      const stem = fileName.slice(0, -3);
      const description =
        field(front, "description") ||
        text
          .split("\n")
          .map((line) => line.trim())
          .find((line) => line.length > 0 && !line.startsWith("---") && !line.startsWith("#")) ||
        "";
      push(rows, seen, {
        name: field(front, "name") || stem,
        description,
        hint: field(front, "argument-hint"),
        source: "cursor",
        path: file,
      });
    }
  }
}

const DOC = "/root/.grok/docs/user-guide/04-slash-commands.md";

let cache: { at: number; rows: SessionCommand[] } | null = null;

async function readBuiltins(rows: SessionCommand[], seen: Set<string>) {
  let text = "";
  try {
    text = await readFile(DOC, "utf8");
  } catch {
    return;
  }
  for (const part of text.split(/^### /m).slice(1)) {
    const newline = part.indexOf("\n");
    const head = newline < 0 ? part : part.slice(0, newline);
    const body = newline < 0 ? "" : part.slice(newline + 1);
    const names = [...head.matchAll(/`\/([A-Za-z0-9_.:-]+)/g)]
      .map((match) => match[1])
      .filter((name) => NAME.test(name));
    if (names.length === 0) continue;
    const hint = (head.match(/`\/[A-Za-z0-9_.:-]+([^`]*)`/)?.[1] ?? "").trim();
    const description = builtinSentence(body);
    const aliasAt = body.slice(0, 500).search(/Alias(?:es)?:/);
    const aliasLine = aliasAt < 0 ? "" : body.slice(aliasAt, aliasAt + 220);
    const aliases = [...aliasLine.matchAll(/`\/([A-Za-z0-9_.:-]+)`/g)]
      .map((match) => match[1])
      .filter((name) => NAME.test(name) && !names.includes(name));
    for (const name of names) {
      push(rows, seen, { name, description, hint, source: "builtin", path: "" });
    }
    for (const name of aliases) {
      push(rows, seen, { name, description, hint: hint || "псевдонім", source: "builtin", path: "" });
    }
  }
}

function builtinSentence(body: string) {
  const line = body
    .split("\n")
    .map((row) => row.trim())
    .find((row) => row.length > 0 && !/^[#>`|\-*]/.test(row));
  if (!line) return "";
  const plain = line.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/`([^`]+)`/g, "$1");
  return (plain.split(/(?<=\.)\s/)[0] ?? plain).trim();
}

export async function readSlashCatalog(): Promise<SessionCommand[]> {
  if (cache && Date.now() - cache.at < 60_000) return cache.rows;
  const rows: SessionCommand[] = [];
  const seen = new Set<string>();
  await readBuiltins(rows, seen);
  await readSkills(rows, seen);
  await readCommands(rows, seen);
  cache = { at: Date.now(), rows };
  return rows;
}

export function skillPrompt(name: string, file: string, args: string) {
  const visible = `/${name}${args ? ` ${args}` : ""}`;
  return [
    visible,
    "",
    `The user invoked the slash command /${name}. Read ${file} and follow that skill exactly. Command arguments: ${args || "(none)"}`,
  ].join("\n");
}
