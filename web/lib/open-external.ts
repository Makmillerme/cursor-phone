import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

const TERMUX_OPEN = "/data/data/com.termux/files/usr/bin/termux-open-url";

export function firstHttpUrl(text: string) {
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  return match?.[0]?.replace(/[),.;]+$/, "") ?? null;
}

/** Open http(s) in the Android browser via Termux when available. */
export function openExternalUrl(url: string) {
  if (!/^https?:\/\//i.test(url)) return false;
  if (existsSync(TERMUX_OPEN)) {
    try {
      const child = spawn(TERMUX_OPEN, [url], {
        detached: true,
        stdio: "ignore",
      });
      child.unref();
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
