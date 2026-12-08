import { agentLogout, checkAgentUpdate } from "@/lib/agent-cli";
import { clearCli, peekCli, refreshCli } from "@/lib/cli-status";
import { agentBin, agentBinExists } from "@/lib/runtime-config";
import { readSetupState, writeSetupState } from "@/lib/setup-state";
import { getWorkspaceTarget, targetLabel } from "@/lib/workspace-target";

export async function GET() {
  const installed = agentBinExists();
  const setup = readSetupState();
  const target = getWorkspaceTarget();
  let version: string | null = null;
  let auth = { loggedIn: false, email: null as string | null, raw: "" };
  if (installed) {
    const cached = peekCli();
    if (cached) {
      version = cached.version;
      auth = { loggedIn: cached.loggedIn, email: cached.email, raw: "" };
      void refreshCli();
    } else {
      const snap = await refreshCli();
      version = snap.version;
      auth = { loggedIn: snap.loggedIn, email: snap.email, raw: "" };
    }
  }
  const ready = installed && auth.loggedIn && setup.containerAcknowledged;
  return Response.json({
    installed,
    agentPath: agentBin(),
    version,
    auth,
    container: {
      acknowledged: setup.containerAcknowledged,
      status: "android-pending",
      message: "Linux-середовище підключимо в Android-збірці",
    },
    ready,
    workspace: target
      ? { kind: target.kind, label: targetLabel(target), target }
      : null,
  });
}

export async function POST(request: Request) {
  let body: { action?: string } = {};
  try {
    body = (await request.json()) as { action?: string };
  } catch {
    body = {};
  }

  if (body.action === "ack-container") {
    const setup = writeSetupState({ containerAcknowledged: true });
    return Response.json({ ok: true, setup });
  }

  if (body.action === "check-update") {
    try {
      return Response.json(await checkAgentUpdate());
    } catch (error) {
      const message = error instanceof Error ? error.message : "Не вдалося перевірити оновлення";
      return Response.json({ error: message }, { status: 400 });
    }
  }

  if (body.action === "logout") {
    const result = await agentLogout();
    clearCli();
    writeSetupState({ containerAcknowledged: readSetupState().containerAcknowledged });
    return Response.json(result);
  }

  return Response.json({ error: "Невідомий запит" }, { status: 400 });
}
