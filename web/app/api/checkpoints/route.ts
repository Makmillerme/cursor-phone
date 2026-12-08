import {
  listThreadCheckpoints,
  restoreTurn,
  snapshotTurnPaths,
} from "@/lib/turn-checkpoints";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const threadId = url.searchParams.get("threadId")?.trim() ?? "";
  if (!threadId) {
    return Response.json({ error: "Немає threadId" }, { status: 400 });
  }
  try {
    const turns = await listThreadCheckpoints(threadId);
    return Response.json({
      turns: turns.map((item) => ({
        turnId: item.turnId,
        createdAt: item.createdAt,
        paths: item.paths.filter((row) => !row.skipped).map((row) => row.relative),
      })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "checkpoints";
    return Response.json({ error: message, turns: [] }, { status: 400 });
  }
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    threadId?: string;
    turnId?: string;
    paths?: string[];
  };
  const threadId = typeof body.threadId === "string" ? body.threadId.trim() : "";
  const turnId = typeof body.turnId === "string" ? body.turnId.trim() : "";
  if (!threadId || !turnId) {
    return Response.json({ error: "Немає threadId/turnId" }, { status: 400 });
  }

  try {
    if (body.action === "snapshot") {
      const paths = Array.isArray(body.paths) ? body.paths.filter((item) => typeof item === "string") : [];
      const manifest = await snapshotTurnPaths(threadId, turnId, paths);
      return Response.json({ ok: true, paths: manifest.paths.length });
    }
    if (body.action === "restore") {
      const result = await restoreTurn(threadId, turnId);
      return Response.json({ ok: true, restored: result.restored });
    }
    return Response.json({ error: "Невідома дія" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "checkpoints";
    return Response.json({ error: message }, { status: 400 });
  }
}
