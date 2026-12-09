import { browseAbsolute, defaultBrowsePath, mutateSandbox } from "@/lib/fs-browse";
import { recordGuiChange } from "@/lib/phone-change-log";
import { workspaceSuggestion } from "@/lib/runtime-config";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const hasPath = url.searchParams.has("path");
  const raw = url.searchParams.get("path");
  const target = hasPath ? (raw ?? "") : workspaceSuggestion() || defaultBrowsePath();
  try {
    const directory = await browseAbsolute(target);
    return Response.json(directory);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося відкрити теку";
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function POST(request: Request) {
  let body: { op?: string; path?: string; name?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }
  const op =
    body.op === "create-dir" || body.op === "rename" || body.op === "delete" ? body.op : null;
  const target = typeof body.path === "string" ? body.path.trim() : "";
  const name = typeof body.name === "string" ? body.name : "";
  if (!op || !target) {
    return Response.json({ error: "Потрібні op і path" }, { status: 400 });
  }
  try {
    const result = await mutateSandbox(op, target, name);
    recordGuiChange("workspace-fs", `${op} ${result.absolute}`);
    return Response.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Операція не вдалась";
    return Response.json({ error: message }, { status: 400 });
  }
}
