import { stat } from "node:fs/promises";
import path from "node:path";

import { killHost } from "@/lib/acp-host";
import { invalidateThreadList } from "@/lib/threads";
import { stopAllSessions } from "@/lib/agent-session";
import { recordGuiChange } from "@/lib/phone-change-log";
import { closeAllPtys } from "@/lib/pty-hub";
import { workspaceSuggestion } from "@/lib/runtime-config";
import { probeSsh } from "@/lib/ssh";
import {
  clearWorkspaceTarget,
  getWorkspaceTarget,
  setLocalWorkspace,
  setSshWorkspace,
  targetLabel,
} from "@/lib/workspace-target";
import { assertAllowedWorkspacePath, defaultWorkspaceSuggestion } from "@/lib/workspace-roots";

function resetRuntimeForWorkspace() {
  stopAllSessions();
  killHost();
  closeAllPtys();
  invalidateThreadList();
}

export async function GET() {
  const target = getWorkspaceTarget();
  return Response.json({
    workspace: target?.kind === "local" ? target.path : target ? targetLabel(target) : null,
    target,
    label: target ? targetLabel(target) : null,
    suggestion: defaultWorkspaceSuggestion() || workspaceSuggestion(),
  });
}

export async function POST(request: Request) {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  try {
    if (body.kind === "ssh" || body.action === "ssh") {
      const target = setSshWorkspace({
        user: String(body.user ?? ""),
        host: String(body.host ?? ""),
        port: typeof body.port === "number" ? body.port : Number(body.port) || 22,
        identity: typeof body.identity === "string" ? body.identity : null,
        cwd: String(body.cwd ?? ""),
      });
      resetRuntimeForWorkspace();
      recordGuiChange("workspace", `ssh ${target.user}@${target.host}:${target.cwd}`);
      const probe = await probeSsh(target);
      if (!probe.agentInstalled) {
        return Response.json(
          {
            error:
              "На remote немає Cursor CLI (agent). Встанови його там і зроби agent login, потім підключись знову.",
            probe,
            target,
          },
          { status: 400 },
        );
      }
      if (!probe.auth.loggedIn) {
        return Response.json(
          {
            error:
              "На remote agent не залогінений. Відкрий SSH-термінал і виконай agent login на тій машині.",
            probe,
            target,
          },
          { status: 400 },
        );
      }
      return Response.json({
        workspace: targetLabel(target),
        target,
        label: targetLabel(target),
        probe,
      });
    }

    const dir = typeof body.path === "string" ? body.path.trim() : "";
    if (!dir) {
      return Response.json({ error: "Вкажи шлях до директорії" }, { status: 400 });
    }
    const allowed = await assertAllowedWorkspacePath(dir);
    const info = await stat(allowed.absolute);
    if (!info.isDirectory()) {
      return Response.json({ error: "Це не директорія" }, { status: 400 });
    }
    const target = setLocalWorkspace(allowed.absolute);
    resetRuntimeForWorkspace();
    recordGuiChange("workspace", `local ${target.path}`);
    return Response.json({
      workspace: target.path,
      target,
      label: targetLabel(target),
      name: path.basename(target.path) || target.path,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося обрати директорію";
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function DELETE() {
  clearWorkspaceTarget();
  resetRuntimeForWorkspace();
  recordGuiChange("workspace", "cleared");
  return Response.json({ workspace: null, target: null });
}
