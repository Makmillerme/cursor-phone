"use client";

import { SettingsIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LOCALES } from "@/lib/i18n";
import { isFamilyHidden, parseModelId } from "@/lib/model-variant";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { SettingsMcp } from "@/components/settings-mcp";
import { Switch } from "@/components/ui/switch";
import {
  clearSettingsCache,
  loadCatalog,
  loadGithub,
  loadSettings,
  patchSettings,
  peekCatalog,
  peekGithub,
  peekSettings,
  subscribeCatalog,
  subscribeGithub,
  subscribeSettings,
  type SettingsPayload,
} from "@/lib/sheet-data";

type ModelRow = { id: string; name: string };

export function SettingsSheet({
  open,
  onOpenChange,
  onLoggedOut,
  showTrigger = true,
  models = [],
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onLoggedOut?: () => void;
  showTrigger?: boolean;
  models?: ModelRow[];
}) {
  const { t, locale, setLocale } = useI18n();
  const [internalOpen, setInternalOpen] = useState(false);
  const controlled = typeof open === "boolean";
  const sheetOpen = controlled ? Boolean(open) : internalOpen;
  const setSheetOpen = (next: boolean) => {
    if (controlled) onOpenChange?.(next);
    else setInternalOpen(next);
    if (!next) document.body.style.removeProperty("pointer-events");
  };
  const [data, setData] = useState<SettingsPayload | null>(() => peekSettings());
  const [section, setSection] = useState<"app" | "plan" | "customize" | "models" | "mcp" | "integrations">("app");
  const [catalog, setCatalog] = useState<ModelRow[]>(() => peekCatalog()?.models.length ? peekCatalog()!.models : models);
  const [variants, setVariants] = useState(() => peekCatalog()?.variants ?? []);
  const [catalogError, setCatalogError] = useState<string | null>(() => peekCatalog()?.error ?? null);
  const [github, setGithub] = useState(() => peekGithub() ?? { connected: false, user: null });
  const [token, setToken] = useState("");

  useEffect(() => subscribeSettings(setData), []);
  useEffect(() => subscribeCatalog((snap) => {
    if (snap.models.length) {
      setCatalog(snap.models);
      setVariants(snap.variants ?? []);
      setCatalogError(null);
    } else {
      setCatalogError(snap.error || t("settings.modelsEmpty"));
    }
  }), [t]);
  useEffect(() => subscribeGithub(setGithub), []);

  useEffect(() => {
    void loadSettings().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!sheetOpen) return;
    let cancelled = false;
    void loadSettings({ cli: true }).catch(() => {
      if (!cancelled) toast.error(t("settings.openFail"));
    });
    const timer = window.setInterval(() => {
      if (cancelled || peekSettings()?.auth.email) {
        window.clearInterval(timer);
        return;
      }
      void loadSettings({ cli: true, force: true }).catch(() => undefined);
    }, 1500);
    const stop = window.setTimeout(() => window.clearInterval(timer), 12_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [sheetOpen, t]);

  useEffect(() => {
    if (!sheetOpen || section !== "models") return;
    void loadCatalog(true)
      .then((snap) => {
        if (snap.models.length) {
          setCatalog(snap.models);
          setVariants(snap.variants ?? []);
          setCatalogError(null);
        } else {
          setCatalogError(snap.error || t("settings.modelsEmpty"));
        }
      })
      .catch(() => setCatalogError(t("settings.modelsFail")));
  }, [sheetOpen, section, t]);

  useEffect(() => {
    if (!sheetOpen || section !== "integrations") return;
    void loadGithub().catch(() => undefined);
  }, [sheetOpen, section]);

  async function githubAction(action: "github-connect" | "github-disconnect") {
    const response = await fetch("/api/integrations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, token }),
    });
    const body = (await response.json()) as {
      error?: string;
      github?: { connected: boolean; user: string | null };
    };
    if (!response.ok || !body.github) {
      toast.error(body.error || t("settings.integrationFail"));
      return;
    }
    setGithub(body.github);
    setToken("");
    toast.success(body.github.connected ? t("settings.githubOn") : t("settings.githubOff"));
  }

  async function save(patch: Partial<SettingsPayload["settings"]>) {
    if (!data) return;
    const next = { ...data.settings, ...patch };
    const response = await fetch("/api/settings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(next),
    });
    const body = (await response.json()) as { settings: SettingsPayload["settings"] };
    const updated = { ...data, settings: body.settings };
    setData(updated);
    patchSettings(updated);
  }

  async function logout() {
    const response = await fetch("/api/setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    if (!response.ok) {
      toast.error(t("settings.logoutFail"));
      return;
    }
    await fetch("/api/workspace", { method: "DELETE" });
    clearSettingsCache();
    setSheetOpen(false);
    onLoggedOut?.();
  }

  const email = data?.auth.email || t("settings.title");
  const initial = (data?.auth.email || "U").slice(0, 1).toUpperCase();

  return (
    <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
      {showTrigger ? (
        <SheetTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            className="h-auto w-full justify-start gap-3 rounded-xl bg-white px-3 py-2.5 text-left text-black hover:bg-white hover:text-black aria-expanded:bg-white aria-expanded:text-black dark:bg-white dark:text-black dark:hover:bg-white dark:hover:text-black dark:aria-expanded:bg-white dark:aria-expanded:text-black"
          >
            <span className="flex size-8 items-center justify-center rounded-full bg-neutral-200 text-xs font-semibold">
              {initial}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {email}
            </span>
            <SettingsIcon className="size-4 shrink-0 text-neutral-700" />
          </Button>
        </SheetTrigger>
      ) : null}
      <SheetContent side="bottom" className="flex h-[85dvh] max-h-[85dvh] w-full max-w-full min-w-0 flex-col gap-0 overflow-x-hidden overflow-y-hidden p-0 data-[side=bottom]:h-[85dvh]">
        <SheetHeader className="border-b">
          <SheetTitle>{t("settings.title")}</SheetTitle>
          <SheetDescription>{data?.auth.email || "Cursor Phone"}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-wrap gap-1 border-b px-2 py-2">
          {(
            [
              ["app", t("settings.app")],
              ["plan", t("settings.tabPlan")],
              ["customize", t("settings.tabCustomize")],
              ["models", t("settings.models")],
              ["mcp", t("settings.mcp")],
              ["integrations", t("settings.tabIntegrations")],
            ] as const
          ).map(([id, label]) => (
            <Button
              key={id}
              size="sm"
              variant={section === id ? "secondary" : "ghost"}
              onClick={() => setSection(id)}
            >
              {label}
            </Button>
          ))}
        </div>
        <div className="min-h-0 w-full min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
          <div className="flex w-full max-w-full min-w-0 flex-col gap-3 overflow-x-hidden px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {section === "app" ? (
              <>
                <div className="rounded-xl border p-3 font-mono text-xs">
                  <p>{t("settings.cli", { version: data?.version || t("setup.na") })}</p>
                  <p className="mt-1 text-muted-foreground">{t("settings.container")}</p>
                  <p className="mt-1">{t("settings.target", { label: data?.label || t("settings.noTarget") })}</p>
                </div>
                <div className="rounded-xl border p-3">
                  <p className="text-sm">{t("settings.language")}</p>
                  <div className="mt-2 flex gap-2">
                    {LOCALES.map((item) => (
                      <Button
                        key={item.id}
                        size="sm"
                        variant={locale === item.id ? "secondary" : "ghost"}
                        onClick={() => setLocale(item.id)}
                      >
                        {item.label}
                      </Button>
                    ))}
                  </div>
                </div>
                <Button variant="destructive" onClick={() => void logout()}>
                  {t("settings.logout")}
                </Button>
              </>
            ) : null}
            {section === "plan" ? (
              <div className="rounded-xl border p-3">
                <p className="font-mono text-sm">{data?.auth.email || "—"}</p>
                <p className="mt-2 font-mono text-xs text-muted-foreground">
                  {t("settings.planHint")}
                </p>
                <Button className="mt-3" asChild>
                  <a href={data?.planUrl || "https://cursor.com/settings"} target="_blank" rel="noreferrer">
                    {t("settings.openPlan")}
                  </a>
                </Button>
              </div>
            ) : null}
            {section === "customize" ? (
              <div className="flex items-center justify-between rounded-xl border px-3 py-3">
                <div>
                  <p className="text-sm">{t("settings.compact")}</p>
                  <p className="font-mono text-xs text-muted-foreground">{t("settings.compactHint")}</p>
                </div>
                <Switch
                  checked={Boolean(data?.settings.compactComposer)}
                  onCheckedChange={(checked) => void save({ compactComposer: checked })}
                />
              </div>
            ) : null}
            {section === "models" ? (
              <div className="flex flex-col gap-2">
                <p className="font-mono text-xs text-muted-foreground">
                  {t("settings.modelsHint")}
                </p>
                {catalog.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {catalogError || t("settings.modelsLoading")}
                  </p>
                ) : (
                  catalog.map((model) => {
                    const hidden = isFamilyHidden(
                      model.id,
                      data?.settings.hiddenModels ?? [],
                      variants,
                    );
                    return (
                      <div
                        key={model.id}
                        className="flex items-center justify-between rounded-xl border px-3 py-2"
                      >
                        <span className="truncate text-sm">{model.name}</span>
                        <Switch
                          checked={!hidden}
                          onCheckedChange={(checked) => {
                            const current = data?.settings.hiddenModels ?? [];
                            const withoutFamily = current.filter(
                              (id) => parseModelId(id).family !== model.id,
                            );
                            const next = checked ? withoutFamily : [...withoutFamily, model.id];
                            void save({ hiddenModels: next });
                          }}
                        />
                      </div>
                    );
                  })
                )}
              </div>
            ) : null}
            <div className={section === "mcp" ? "flex min-w-0 flex-col overflow-x-hidden" : "hidden"}>
              <SettingsMcp active={sheetOpen && section === "mcp"} />
            </div>
            {section === "integrations" ? (
              <div className="flex flex-col gap-3 rounded-xl border p-3">
                <p className="text-sm font-medium">{t("settings.github")}</p>
                {github.connected ? (
                  <>
                    <p className="font-mono text-xs text-muted-foreground">
                      {t("settings.githubAs", { user: github.user || "" })}
                    </p>
                    <Button variant="outline" onClick={() => void githubAction("github-disconnect")}>
                      {t("settings.disconnect")}
                    </Button>
                  </>
                ) : (
                  <>
                    <p className="font-mono text-xs text-muted-foreground">
                      {t("settings.githubToken")}
                    </p>
                    <Input
                      type="password"
                      value={token}
                      placeholder="ghp_..."
                      onChange={(event) => setToken(event.target.value)}
                    />
                    <Button disabled={!token.trim()} onClick={() => void githubAction("github-connect")}>
                      {t("settings.connect")}
                    </Button>
                  </>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
