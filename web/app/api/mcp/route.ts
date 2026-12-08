import { connection } from "next/server";

import {
  addCursorMcp,
  listCursorMcp,
  readMcpJsonText,
  removeCursorMcp,
  toggleCursorMcp,
  writeMcpJsonText,
  type McpScope,
} from "@/lib/cursor-mcp-config";

function scopeOf(value: unknown): McpScope {
  return value === "project" ? "project" : "user";
}

export async function GET(request: Request) {
  await connection();
  const url = new URL(request.url);
  try {
    if (url.searchParams.get("raw") === "1") {
      const scope = scopeOf(url.searchParams.get("scope"));
      return Response.json(
        { ...listCursorMcp(), text: readMcpJsonText(scope) },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    return Response.json(listCursorMcp(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося прочитати MCP";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let body: {
    action?: string;
    scope?: unknown;
    id?: unknown;
    enabled?: unknown;
    transport?: unknown;
    command?: unknown;
    args?: unknown;
    url?: unknown;
    text?: unknown;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }
  try {
    const scope = scopeOf(body.scope);
    const id = typeof body.id === "string" ? body.id : "";
    if (body.action === "toggle") {
      if (!id) return Response.json({ error: "Немає ім'я" }, { status: 400 });
      toggleCursorMcp(scope, id, body.enabled !== false);
    } else if (body.action === "remove") {
      if (!id) return Response.json({ error: "Немає ім'я" }, { status: 400 });
      removeCursorMcp(scope, id);
    } else if (body.action === "add") {
      addCursorMcp({
        scope,
        id,
        transport: body.transport === "http" ? "http" : "stdio",
        command: typeof body.command === "string" ? body.command : "",
        args: Array.isArray(body.args) ? body.args.map(String) : [],
        url: typeof body.url === "string" ? body.url : "",
      });
    } else if (body.action === "write-json") {
      writeMcpJsonText(scope, typeof body.text === "string" ? body.text : "");
    } else {
      return Response.json({ error: "Невідомий запит" }, { status: 400 });
    }
    return Response.json(listCursorMcp());
  } catch (error) {
    const message = error instanceof Error ? error.message : "Помилка MCP";
    return Response.json({ error: message }, { status: 400 });
  }
}
