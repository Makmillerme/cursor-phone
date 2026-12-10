import { dropSession, markThreadSessionReset } from "@/lib/agent-session";
import { truncateThreadHistory } from "@/lib/threads";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      threadId?: unknown;
      keepMessages?: unknown;
      keepUserTurns?: unknown;
    };
    const threadId =
      typeof body.threadId === "string" && /^[0-9a-f-]{36}$/i.test(body.threadId.trim())
        ? body.threadId.trim()
        : null;
    if (!threadId) {
      return Response.json({ error: "Потрібен threadId" }, { status: 400 });
    }
    const keepMessages =
      typeof body.keepMessages === "number" && Number.isFinite(body.keepMessages)
        ? Math.max(0, Math.floor(body.keepMessages))
        : 0;
    const keepUserTurns =
      typeof body.keepUserTurns === "number" && Number.isFinite(body.keepUserTurns)
        ? Math.max(0, Math.floor(body.keepUserTurns))
        : 0;

    // Drop immediately — do not wait up to 10s on interrupt; next acquire must be fresh ACP.
    dropSession(threadId);
    markThreadSessionReset(threadId);
    await truncateThreadHistory(threadId, keepUserTurns, keepMessages);

    return Response.json({ ok: true, keepMessages, keepUserTurns });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося обрізати чат";
    return Response.json({ error: message }, { status: 500 });
  }
}
