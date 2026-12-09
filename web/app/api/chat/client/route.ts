import { respondClientRequest } from "@/lib/agent-session";
import { saveWorkspacePlan } from "@/lib/plan-files";

export async function POST(request: Request) {
  let body: {
    requestId?: unknown;
    kind?: unknown;
    outcome?: unknown;
    name?: unknown;
    overview?: unknown;
    plan?: unknown;
    todos?: unknown;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Некоректне тіло" }, { status: 400 });
  }
  const kind = typeof body.kind === "string" ? body.kind : "";
  const outcome = body.outcome;
  const requestId = typeof body.requestId === "number" ? body.requestId : Number(body.requestId);
  try {
    if (kind === "plan-preview") {
      const todos = Array.isArray(body.todos)
        ? body.todos.flatMap((item) => {
            if (!item || typeof item !== "object") return [];
            const row = item as { id?: unknown; content?: unknown; status?: unknown };
            if (typeof row.id !== "string" || typeof row.content !== "string") return [];
            return [
              {
                id: row.id,
                content: row.content,
                status: typeof row.status === "string" ? row.status : "pending",
              },
            ];
          })
        : [];
      const saved = saveWorkspacePlan({
        name: typeof body.name === "string" ? body.name : undefined,
        overview: typeof body.overview === "string" ? body.overview : undefined,
        plan: typeof body.plan === "string" ? body.plan : "",
        todos,
      });
      return Response.json({ ok: true, path: saved.path, relative: saved.relative, planUri: saved.planUri });
    }
    if (!Number.isFinite(requestId)) {
      return Response.json({ error: "Невірний requestId" }, { status: 400 });
    }
    if (kind === "plan") {
      const raw =
        outcome && typeof outcome === "object"
          ? (outcome as { outcome?: unknown })
          : { outcome };
      const decision = typeof raw.outcome === "string" ? raw.outcome : "";
      if (decision === "accepted") {
        const todos = Array.isArray(body.todos)
          ? body.todos.flatMap((item) => {
              if (!item || typeof item !== "object") return [];
              const row = item as { id?: unknown; content?: unknown; status?: unknown };
              if (typeof row.id !== "string" || typeof row.content !== "string") return [];
              return [
                {
                  id: row.id,
                  content: row.content,
                  status: typeof row.status === "string" ? row.status : "pending",
                },
              ];
            })
          : [];
        const saved = saveWorkspacePlan({
          name: typeof body.name === "string" ? body.name : undefined,
          overview: typeof body.overview === "string" ? body.overview : undefined,
          plan: typeof body.plan === "string" ? body.plan : "",
          todos,
        });
        respondClientRequest(requestId, {
          outcome: { outcome: "accepted", planUri: saved.planUri },
        });
        return Response.json({ ok: true, path: saved.path, relative: saved.relative, planUri: saved.planUri });
      }
      respondClientRequest(requestId, {
        outcome: { outcome: decision === "cancelled" ? "cancelled" : "rejected" },
      });
      return Response.json({ ok: true });
    }
    if (kind === "ask" || kind === "permission") {
      respondClientRequest(requestId, { outcome });
      return Response.json({ ok: true });
    }
    respondClientRequest(
      requestId,
      typeof outcome === "object" && outcome ? (outcome as Record<string, unknown>) : {},
    );
    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося відповісти";
    return Response.json({ error: message }, { status: 500 });
  }
}
