import { dbReadDraft, dbWriteDraft } from "@/lib/chat-db";
import { requireWorkspace } from "@/lib/runtime-config";

export async function GET(request: Request) {
  try {
    const threadId = new URL(request.url).searchParams.get("threadId") || "";
    if (!threadId) return Response.json({ error: "Немає треду" }, { status: 400 });
    const workspace = requireWorkspace();
    const text = await dbReadDraft(workspace, threadId);
    return Response.json({ text }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося прочитати чернетку";
    return Response.json({ error: message, text: "" }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as { threadId?: unknown; text?: unknown };
    const threadId = typeof body.threadId === "string" ? body.threadId : "";
    const text = typeof body.text === "string" ? body.text : "";
    if (!threadId) return Response.json({ error: "Немає треду" }, { status: 400 });
    const workspace = requireWorkspace();
    await dbWriteDraft(workspace, threadId, text);
    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося зберегти чернетку";
    return Response.json({ error: message }, { status: 503 });
  }
}
