import { dropSession } from "@/lib/grok-session";
import { deleteThread, listThreads } from "@/lib/threads";

export async function GET() {
  const threads = await listThreads();
  return Response.json(
    { threads },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(request: Request) {
  let id = "";
  try {
    const body = (await request.json()) as { id?: unknown };
    id = typeof body.id === "string" ? body.id : "";
  } catch {
    id = "";
  }
  if (!id) return Response.json({ error: "Немає треду" }, { status: 400 });
  try {
    dropSession(id);
    await deleteThread(id);
    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося видалити";
    return Response.json({ error: message }, { status: 400 });
  }
}
