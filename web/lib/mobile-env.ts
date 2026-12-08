import { cpSync, existsSync, mkdirSync, renameSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** Prefer CURSOR_MOBILE_* with CURSOR_PHONE_* fallback. */
export function mobileEnv(...keys: string[]) {
  for (const key of keys) {
    const value = process.env[key]?.trim();
    if (value) return value;
  }
  return null;
}

export function mobileHomeDir() {
  return mobileEnv("CURSOR_MOBILE_HOME", "CURSOR_PHONE_HOME", "HOME") ?? os.homedir();
}

let stateMigrated = false;

/** App state dir: ~/.cursor-mobile, migrating from ~/.cursor-phone when needed. */
export function mobileStateDir() {
  const forced = mobileEnv("CURSOR_MOBILE_STATE", "CURSOR_PHONE_STATE");
  if (forced) return forced;
  const home = mobileHomeDir();
  const next = path.join(home, ".cursor-mobile");
  const prev = path.join(home, ".cursor-phone");
  if (!stateMigrated) {
    stateMigrated = true;
    try {
      if (!existsSync(next) && existsSync(prev)) {
        try {
          renameSync(prev, next);
        } catch {
          mkdirSync(next, { recursive: true });
          cpSync(prev, next, { recursive: true });
        }
      }
    } catch {
      // keep reading whichever exists
    }
  }
  if (existsSync(next)) return next;
  if (existsSync(prev)) return prev;
  return next;
}

export const MOBILE_MCP_NAME = "cursor-mobile";
export const LEGACY_PHONE_MCP_NAME = "cursor-phone";

export function isBuiltinMobileMcp(id: string) {
  return id === MOBILE_MCP_NAME || id === LEGACY_PHONE_MCP_NAME;
}
