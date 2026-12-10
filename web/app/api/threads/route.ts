import { dropSession } from "@/lib/agent-session";
import { deleteThread, getThread, listThreads } from "@/lib/threads";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    if (id) {
      const full = url.searchParams.get("full") === "1";
      const rawTail = url.searchParams.get("tail");
      const parsedTail = rawTail != null && rawTail !== "" ? Number(rawTail) : undefined;
      const tail = full
        ? null
        : Number.isFinite(parsedTail) && (parsedTail as number) > 0
          ? Math.floor(parsedTail as number)
          : undefined;
      const thread = await getThread(id, tail === undefined && !full ? undefined : { tail: tail ?? null });
      if (!thread) return Response.json({ error: "Немає треду" }, { status: 404 });
      return Response.json({ thread }, { headers: { "Cache-Control": "no-store" } });
    }
    const threads = await listThreads();
    return Response.json({ threads }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося прочитати треди";
    return Response.json({ error: message, threads: [] }, { status: 503 });
  }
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
