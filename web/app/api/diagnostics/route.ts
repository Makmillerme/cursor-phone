import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";

import { stateDir, workspaceDir } from "@/lib/runtime-config";

type Entry = {
  at?: string;
  scope?: string;
  message?: string;
  stack?: string;
  url?: string;
};

function logPath() {
  const workspace = workspaceDir();
  if (workspace) return path.join(workspace, ".cursor", "mobile-errors.jsonl");
  return path.join(stateDir(), "mobile-errors.jsonl");
}

export async function GET() {
  try {
    const file = logPath();
    const text = await readFile(file, "utf8").catch(() => "");
    const lines = text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(-100);
    const entries = lines
      .map((line) => {
        try {
          return JSON.parse(line) as Entry;
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    return Response.json({ entries, path: file });
  } catch (error) {
    return Response.json(
      { entries: [], error: error instanceof Error ? error.message : "diagnostics" },
      { status: 200 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { entries?: Entry[] };
    const entries = Array.isArray(body.entries) ? body.entries.slice(0, 40) : [];
    if (entries.length === 0) return Response.json({ ok: true });
    const file = logPath();
    await mkdir(path.dirname(file), { recursive: true });
    const chunk = entries
      .map((entry) =>
        JSON.stringify({
          at: entry.at || new Date().toISOString(),
          scope: String(entry.scope || "client").slice(0, 120),
          message: String(entry.message || "").slice(0, 2000),
          ...(entry.stack ? { stack: String(entry.stack).slice(0, 8000) } : {}),
          ...(entry.url ? { url: String(entry.url).slice(0, 500) } : {}),
        }),
      )
      .join("\n");
    await appendFile(file, `${chunk}\n`, "utf8");
    return Response.json({ ok: true, path: file });
  } catch {
    return Response.json({ ok: false }, { status: 200 });
  }
}
