import { readFileSync } from "node:fs";

import { settingsStateFile } from "@/lib/runtime-config";

export type PhoneSettings = {
  hiddenModels: string[];
  compactComposer: boolean;
  locale: string;
  yoloMode: boolean;
  sandbox: boolean;
  worktree: boolean;
};

export function readPhoneSettings(): PhoneSettings {
  try {
    const parsed = JSON.parse(readFileSync(settingsStateFile(), "utf8")) as Partial<PhoneSettings>;
    return {
      hiddenModels: Array.isArray(parsed.hiddenModels)
        ? parsed.hiddenModels.filter((item): item is string => typeof item === "string")
        : [],
      compactComposer: Boolean(parsed.compactComposer),
      locale: typeof parsed.locale === "string" ? parsed.locale : "uk",
      yoloMode: typeof parsed.yoloMode === "boolean" ? parsed.yoloMode : true,
      sandbox: Boolean(parsed.sandbox),
      worktree: Boolean(parsed.worktree),
    };
  } catch {
    return {
      hiddenModels: [],
      compactComposer: false,
      locale: "uk",
      yoloMode: true,
      sandbox: false,
      worktree: false,
    };
  }
}
