import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { agentAuthStatus, agentVersion } from "@/lib/agent-cli";
import { settingsStateFile, stateDir } from "@/lib/runtime-config";

export const CLI_STATUS_TTL_MS = 120_000;

export type CliSnap = {
  version: string | null;
  email: string | null;
  loggedIn: boolean;
  at: number;
};

type Slot = {
  snap: CliSnap | null;
  inflight: Promise<CliSnap> | null;
};

function slot(): Slot {
  const globalState = globalThis as typeof globalThis & { cursorPhoneCli?: Slot };
  if (!globalState.cursorPhoneCli) {
    globalState.cursorPhoneCli = { snap: null, inflight: null };
  }
  return globalState.cursorPhoneCli;
}

function fromDisk(): CliSnap | null {
  try {
    const parsed = JSON.parse(readFileSync(settingsStateFile(), "utf8")) as {
      cli?: { version?: string | null; email?: string | null; loggedIn?: boolean; at?: number };
    };
    if (!parsed.cli) return null;
    return {
      version: parsed.cli.version ?? null,
      email: parsed.cli.email ?? null,
      loggedIn: Boolean(parsed.cli.loggedIn),
      at: typeof parsed.cli.at === "number" ? parsed.cli.at : 0,
    };
  } catch {
    return null;
  }
}

function persist(snap: CliSnap) {
  mkdirSync(stateDir(), { recursive: true });
  let current: Record<string, unknown> = {};
  try {
    current = JSON.parse(readFileSync(settingsStateFile(), "utf8")) as Record<string, unknown>;
  } catch {
    current = {};
  }
  current.cli = snap;
  writeFileSync(settingsStateFile(), `${JSON.stringify(current, null, 2)}\n`);
}

export function peekCli(): CliSnap | null {
  const memory = slot();
  if (memory.snap) return memory.snap;
  const disk = fromDisk();
  if (disk) memory.snap = disk;
  return disk;
}

export function applyCli(settings: { cli: { version: string | null; email: string | null; loggedIn: boolean } }) {
  const snap = peekCli();
  if (!snap) return settings.cli;
  settings.cli = { version: snap.version, email: snap.email, loggedIn: snap.loggedIn };
  return settings.cli;
}

export function clearCli() {
  const memory = slot();
  memory.snap = {
    version: null,
    email: null,
    loggedIn: false,
    at: 0,
  };
  persist(memory.snap);
}

export async function refreshCli(force = false): Promise<CliSnap> {
  const memory = slot();
  const now = Date.now();
  if (!force && memory.snap && now - memory.snap.at < CLI_STATUS_TTL_MS) return memory.snap;
  const disk = memory.snap ?? fromDisk();
  if (!force && disk && now - disk.at < CLI_STATUS_TTL_MS) {
    memory.snap = disk;
    return disk;
  }
  if (memory.inflight) return memory.inflight;
  memory.inflight = (async () => {
    const [auth, version] = await Promise.all([agentAuthStatus(), agentVersion()]);
    const snap: CliSnap = {
      version,
      email: auth.email,
      loggedIn: auth.loggedIn,
      at: Date.now(),
    };
    memory.snap = snap;
    persist(snap);
    return snap;
  })().finally(() => {
    memory.inflight = null;
  });
  return memory.inflight;
}
