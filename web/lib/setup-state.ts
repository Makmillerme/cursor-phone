import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { setupStateFile, stateDir } from "@/lib/runtime-config";

export type SetupState = {
  containerAcknowledged: boolean;
  updatedAt: string;
};

const DEFAULT: SetupState = {
  containerAcknowledged: false,
  updatedAt: "",
};

export function readSetupState(): SetupState {
  try {
    const raw = readFileSync(setupStateFile(), "utf8");
    const parsed = JSON.parse(raw) as Partial<SetupState>;
    return {
      containerAcknowledged: Boolean(parsed.containerAcknowledged),
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
    };
  } catch {
    return { ...DEFAULT };
  }
}

export function writeSetupState(patch: Partial<SetupState>) {
  const next: SetupState = {
    ...readSetupState(),
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  mkdirSync(path.dirname(setupStateFile()) || stateDir(), { recursive: true });
  writeFileSync(setupStateFile(), JSON.stringify(next, null, 2), "utf8");
  return next;
}
