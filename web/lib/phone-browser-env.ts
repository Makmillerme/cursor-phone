import { chmodSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";

import { webDir } from "@/lib/runtime-config";

function apiBase() {
  const override =
    process.env.CURSOR_MOBILE_API?.trim() || process.env.CURSOR_PHONE_API?.trim();
  if (override) return override.replace(/\/+$/, "");
  return `http://127.0.0.1:${process.env.PORT?.trim() || "3000"}`;
}

function ensureExec(file: string) {
  try {
    chmodSync(file, 0o755);
  } catch {
    // Windows or no permission — wrappers still run via node/cmd.
  }
}

export function phoneBrowserEnv(): Record<string, string> {
  const scripts = path.join(webDir(), "scripts");
  const bin = path.join(scripts, "phone-browser-bin");
  const py = path.join(scripts, "phone-pythonpath");
  const cmd = path.join(scripts, "open-in-phone-browser.cmd");
  const sh = path.join(scripts, "open-in-phone-browser.sh");
  const browser = process.platform === "win32" ? cmd : sh;
  const api = apiBase();
  const env: Record<string, string> = {
    CURSOR_MOBILE_API: api,
    CURSOR_PHONE_API: api,
    CURSOR_MOBILE_NODE: process.execPath,
    CURSOR_PHONE_NODE: process.execPath,
    // Prefer Mobile routing; wrappers never launch the OS browser.
    BROWSER: existsSync(browser) ? browser : "",
    NO_OPEN_BROWSER: "1",
  };
  if (!env.BROWSER) delete env.BROWSER;
  if (existsSync(sh)) ensureExec(sh);
  if (existsSync(bin)) {
    try {
      for (const name of readdirSync(bin)) ensureExec(path.join(bin, name));
    } catch {
      // ignore
    }
    env.PATH = `${bin}${path.delimiter}${process.env.PATH ?? ""}`;
  }
  if (existsSync(py)) {
    const current = process.env.PYTHONPATH ?? "";
    env.PYTHONPATH = current ? `${py}${path.delimiter}${current}` : py;
  }
  return env;
}
