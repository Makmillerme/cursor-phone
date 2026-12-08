import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { stateDir } from "@/lib/runtime-config";

export type GuiChange = { at: number; kind: string; summary: string };

const MAX = 40;
let cache: GuiChange[] | null = null;

function filePath() {
  return path.join(stateDir(), "gui-changes.json");
}

function load(): GuiChange[] {
  if (cache) return cache;
  try {
    const parsed = JSON.parse(readFileSync(filePath(), "utf8")) as unknown;
    cache = Array.isArray(parsed)
      ? parsed.filter(
          (row): row is GuiChange =>
            Boolean(row) &&
            typeof row === "object" &&
            typeof (row as GuiChange).at === "number" &&
            typeof (row as GuiChange).kind === "string" &&
            typeof (row as GuiChange).summary === "string",
        )
      : [];
  } catch {
    cache = [];
  }
  return cache;
}

export function recordGuiChange(kind: string, summary: string) {
  const rows = load();
  rows.push({
    at: Date.now(),
    kind: kind.trim().slice(0, 40) || "gui",
    summary: summary.replace(/\s+/g, " ").trim().slice(0, 240),
  });
  cache = rows.slice(-MAX);
  mkdirSync(path.dirname(filePath()), { recursive: true });
  writeFileSync(filePath(), `${JSON.stringify(cache)}\n`, "utf8");
}

export function guiChangeContext() {
  const rows = load().slice(-20);
  if (!rows.length) return "";
  return [
    "[Cursor Mobile GUI — user changes]",
    "The user changed the Mobile environment by hand (settings, MCP, files, workspace). These are facts for this session.",
    ...rows.map((row) => {
      const time = new Date(row.at).toISOString().slice(11, 19);
      return `- ${time} ${row.kind}: ${row.summary}`;
    }),
  ].join("\n");
}
