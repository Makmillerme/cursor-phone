import { interruptSession } from "@/lib/agent-session";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { threadId?: unknown };
  const threadId =
    typeof body.threadId === "string" && body.threadId.trim().length > 0 ? body.threadId.trim() : null;
  await interruptSession(threadId);
  return Response.json({ ok: true });
}
