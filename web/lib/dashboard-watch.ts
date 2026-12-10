import net from "node:net";

import { publishBrowser } from "@/lib/browser-hub";

// Serena dashboard :24282 intentionally omitted — MCP works without the UI; auto-open was hijacking Browser.
const PORTS: { port: number; path: string }[] = [
  { port: 6274, path: "/" },
  { port: 6277, path: "/" },
];

type WatchState = {
  timer: ReturnType<typeof setInterval> | null;
  up: Set<number>;
};

function state(): WatchState {
  const root = globalThis as typeof globalThis & { cursorPhoneDashboardWatch?: WatchState };
  if (!root.cursorPhoneDashboardWatch) {
    root.cursorPhoneDashboardWatch = { timer: null, up: new Set() };
  }
  return root.cursorPhoneDashboardWatch;
}

function probe(port: number) {
  return new Promise<boolean>((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port }, () => {
      socket.end();
      resolve(true);
    });
    socket.on("error", () => resolve(false));
    socket.setTimeout(400, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function tick() {
  const slot = state();
  for (const entry of PORTS) {
    const alive = await probe(entry.port);
    if (!alive) {
      slot.up.delete(entry.port);
      continue;
    }
    if (slot.up.has(entry.port)) continue;
    slot.up.add(entry.port);
    publishBrowser({
      url: `http://127.0.0.1:${entry.port}${entry.path}`,
      reveal: true,
    });
  }
}

/** Catch MCP dashboards that open via OS browser helpers and route them into Phone. */
export function startDashboardWatch() {
  const slot = state();
  if (slot.timer) return;
  void tick();
  slot.timer = setInterval(() => {
    void tick();
  }, 2000);
}
