import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { peekCli, refreshCli } from "@/lib/cli-status";
import { recordGuiChange } from "@/lib/phone-change-log";
import { isLocale, type Locale } from "@/lib/i18n";
import { settingsStateFile, stateDir } from "@/lib/runtime-config";
import { getWorkspaceTarget, targetLabel } from "@/lib/workspace-target";

type CliCache = {
  version: string | null;
  email: string | null;
  loggedIn: boolean;
  at?: number;
};

type SettingsState = {
  hiddenModels: string[];
  compactComposer: boolean;
  locale: Locale;
  yoloMode: boolean;
  sandbox: boolean;
  worktree: boolean;
  cli?: CliCache;
};

function readSettings(): SettingsState {
  try {
    const parsed = JSON.parse(readFileSync(settingsStateFile(), "utf8")) as Partial<SettingsState>;
    return {
      hiddenModels: Array.isArray(parsed.hiddenModels)
        ? parsed.hiddenModels.filter((item): item is string => typeof item === "string")
        : [],
      compactComposer: Boolean(parsed.compactComposer),
      locale: isLocale(parsed.locale) ? parsed.locale : "uk",
      yoloMode: typeof parsed.yoloMode === "boolean" ? parsed.yoloMode : true,
      sandbox: Boolean(parsed.sandbox),
      worktree: Boolean(parsed.worktree),
      cli: parsed.cli
        ? {
            version: parsed.cli.version ?? null,
            email: parsed.cli.email ?? null,
            loggedIn: Boolean(parsed.cli.loggedIn),
            at: typeof parsed.cli.at === "number" ? parsed.cli.at : 0,
          }
        : undefined,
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

function writeSettings(next: SettingsState) {
  mkdirSync(stateDir(), { recursive: true });
  writeFileSync(settingsStateFile(), JSON.stringify(next, null, 2), "utf8");
  return next;
}

export async function GET(request: Request) {
  const wantCli = new URL(request.url).searchParams.get("cli") === "1";
  const settings = readSettings();
  const target = getWorkspaceTarget();
  const cached = peekCli();
  const auth = {
    loggedIn: Boolean(cached?.loggedIn ?? settings.cli?.loggedIn),
    email: cached?.email ?? settings.cli?.email ?? null,
    raw: "",
  };
  const version = cached?.version ?? settings.cli?.version ?? null;
  if (wantCli) void refreshCli();
  return Response.json({
    auth,
    version,
    target,
    label: target ? targetLabel(target) : null,
    settings,
    planUrl: "https://cursor.com/settings",
  });
}

export async function POST(request: Request) {
  let body: Partial<SettingsState> = {};
  try {
    body = (await request.json()) as Partial<SettingsState>;
  } catch {
    body = {};
  }
  const current = readSettings();
  const next = writeSettings({
    hiddenModels: Array.isArray(body.hiddenModels) ? body.hiddenModels : current.hiddenModels,
    compactComposer:
      typeof body.compactComposer === "boolean" ? body.compactComposer : current.compactComposer,
    locale: isLocale(body.locale) ? body.locale : current.locale,
    yoloMode: typeof body.yoloMode === "boolean" ? body.yoloMode : current.yoloMode,
    sandbox: typeof body.sandbox === "boolean" ? body.sandbox : current.sandbox,
    worktree: typeof body.worktree === "boolean" ? body.worktree : current.worktree,
    cli: current.cli,
  });
  recordGuiChange(
    "settings",
    `locale=${next.locale} compact=${next.compactComposer} yolo=${next.yoloMode} sandbox=${next.sandbox} worktree=${next.worktree} hidden=${next.hiddenModels.length}`,
  );
  return Response.json({ settings: next });
}
