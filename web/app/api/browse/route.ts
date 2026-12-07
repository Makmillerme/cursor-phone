import { spawn } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";

const DIR = "/root/.cursor-phone";
const URL_FILE = `${DIR}/serena-dashboard.url`;
const ERR_FILE = `${DIR}/serena-dashboard.err`;
const PID_FILE = `${DIR}/serena-dashboard.pid`;
const PY = "/root/.local/share/uv/tools/serena-agent/bin/python";
const SCRIPT = "/root/cursor-phone/web/scripts/serena-dashboard.py";

function running(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function readPid() {
  try {
    const pid = Number((await readFile(PID_FILE, "utf8")).trim());
    return Number.isInteger(pid) && pid > 0 ? pid : 0;
  } catch {
    return 0;
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readReady() {
  try {
    const url = (await readFile(URL_FILE, "utf8")).trim();
    if (url) return { url };
  } catch {
    // The dashboard has not written its address yet.
  }
  try {
    const error = (await readFile(ERR_FILE, "utf8")).trim();
    if (error) return { error };
  } catch {
    // Still starting.
  }
  return null;
}

let opening: Promise<void> | null = null;

async function ensure() {
  const pid = await readPid();
  if (pid && running(pid)) return;
  if (!opening) {
    opening = (async () => {
      await rm(URL_FILE, { force: true });
      await rm(ERR_FILE, { force: true });
      await mkdir(DIR, { recursive: true });
      const child = spawn(PY, [SCRIPT], {
        detached: true,
        stdio: "ignore",
        env: { ...process.env, SERENA_USAGE_REPORTING: "false" },
      });
      child.unref();
      if (child.pid) await writeFile(PID_FILE, String(child.pid));
    })().finally(() => {
      opening = null;
    });
  }
  await opening;
}

export async function POST() {
  try {
    await ensure();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося відкрити Serena";
    return Response.json({ error: message }, { status: 500 });
  }

  for (let attempt = 0; attempt < 40; attempt += 1) {
    const ready = await readReady();
    if (ready && "url" in ready) return Response.json({ url: ready.url });
    if (ready && "error" in ready) return Response.json({ error: ready.error }, { status: 500 });
    await sleep(500);
  }
  return Response.json({ error: "Serena ще не відкрила дашборд" }, { status: 504 });
}
