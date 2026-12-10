import { agentLogout, checkAgentUpdate } from "@/lib/agent-cli";
import { clearCli, peekCli, refreshCli } from "@/lib/cli-status";
import { agentBin, agentBinExists } from "@/lib/runtime-config";
import { readSetupState, writeSetupState } from "@/lib/setup-state";
import { getWorkspaceTarget, targetLabel } from "@/lib/workspace-target";

export async function GET(request: Request) {
  const installed = agentBinExists();
  const setup = readSetupState();
  const target = getWorkspaceTarget();
  const fresh = new URL(request.url).searchParams.get("fresh") === "1";
  let version: string | null = null;
  let auth = { loggedIn: false, email: null as string | null, raw: "" };
  if (installed) {
    const cached = peekCli();
    // When logged out (or ?fresh=1), await a live CLI probe so post-browser login is visible.
    if (!fresh && cached?.loggedIn) {
      version = cached.version;
      auth = { loggedIn: cached.loggedIn, email: cached.email, raw: "" };
      void refreshCli();
    } else {
      const snap = await refreshCli(true);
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
    // Keep Next.js up: logout only clears CLI auth + in-memory CLI cache.
    if (result.ok) {
      clearCli();
    } else {
      // Re-sync cache from live CLI so the UI cannot stick on a stale logged-in snap.
      await refreshCli(true);
    }
    const snap = peekCli() ?? (await refreshCli(true));
    return Response.json({
      ok: result.ok,
      raw: result.raw,
      auth: { loggedIn: snap.loggedIn, email: snap.email },
    });
  }

  return Response.json({ error: "Невідомий запит" }, { status: 400 });
}

