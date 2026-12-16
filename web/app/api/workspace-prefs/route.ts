import {
  dbReadWorkspacePrefs,
  dbTouchThread,
  dbWriteWorkspacePrefs,
} from "@/lib/chat-db";
import { requireWorkspace } from "@/lib/runtime-config";

export async function GET() {
  try {
    const workspace = requireWorkspace();
    const prefs = await dbReadWorkspacePrefs(workspace);
    return Response.json(prefs, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося прочитати prefs";
    return Response.json(
      { error: message, lastThreadId: "", lastModeId: "", lastModel: {} },
      { status: 503 },
    );
  }
}

export async function PUT(request: Request) {
  try {
    const workspace = requireWorkspace();
    const body = (await request.json()) as {
      lastThreadId?: unknown;
      lastModeId?: unknown;
      lastModel?: unknown;
      threadId?: unknown;
      modeId?: unknown;
      config?: unknown;
    };

    const patch: {
      lastThreadId?: string;
      lastModeId?: string;
      lastModel?: { model?: string; reasoning_effort?: string; fast?: string };
    } = {};

    if (typeof body.lastThreadId === "string") patch.lastThreadId = body.lastThreadId;
    if (typeof body.lastModeId === "string") patch.lastModeId = body.lastModeId;
    if (body.lastModel && typeof body.lastModel === "object") {
      const raw = body.lastModel as Record<string, unknown>;
      patch.lastModel = {
        ...(typeof raw.model === "string" ? { model: raw.model } : {}),
        ...(typeof raw.reasoning_effort === "string"
          ? { reasoning_effort: raw.reasoning_effort }
          : {}),
        ...(typeof raw.fast === "string" ? { fast: raw.fast } : {}),
      };
    }

    if (Object.keys(patch).length > 0) {
      await dbWriteWorkspacePrefs(workspace, patch);
    }

    const threadId = typeof body.threadId === "string" ? body.threadId : "";
    if (threadId) {
      const modeId = typeof body.modeId === "string" ? body.modeId : undefined;
      let config: Record<string, string> | undefined;
      if (body.config && typeof body.config === "object") {
        config = {};
        for (const [key, value] of Object.entries(body.config as Record<string, unknown>)) {
          if (typeof value === "string") config[key] = value;
        }
      }
      if (modeId || config) {
        await dbTouchThread(threadId, workspace, { modeId, config });
      }
    }

    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося зберегти prefs";
    return Response.json({ error: message }, { status: 503 });
  }
}
