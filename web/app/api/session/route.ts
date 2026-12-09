import { acquire, createThread, warmHost } from "@/lib/agent-session";
import { promptsFor } from "@/lib/threads";

export async function POST(request: Request) {
  let body: { mode?: string; id?: string } = {};
  try {
    body = (await request.json()) as { mode?: string; id?: string };
  } catch {
    body = {};
  }

  try {
    if (body.mode === "warm") {
      await warmHost();
      return Response.json({ ok: true });
    }
    if (body.mode === "new") {
      const id = await createThread();
      return Response.json({ id, prompts: [] });
    }
    if (body.mode === "open" && body.id) {
      const prompts = await promptsFor(body.id);
      return Response.json({ id: body.id, prompts });
    }
    if (body.mode === "options") {
      const threadId = body.id && body.id !== "live" ? body.id : null;
      const session = await acquire(threadId);
      return Response.json({ id: session.currentId(), ...session.describe() });
    }
    return Response.json({ error: "Невідомий запит" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося відкрити тред";
    return Response.json({ error: message }, { status: 500 });
  }
}
