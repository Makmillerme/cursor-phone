"use client";

import { SettingsIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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

function PlanAbout() {
  const { t } = useI18n();
  const [raw, setRaw] = useState<string>("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    void fetch("/api/agent-tools", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "about" }),
    })
      .then(async (response) => {
        const body = (await response.json()) as { about?: unknown; raw?: string; error?: string };
        if (cancelled) return;
        if (body.about) setRaw(JSON.stringify(body.about, null, 2));
        else setRaw(body.raw || body.error || "");
      })
      .catch((error) => {
        if (!cancelled) setRaw(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <div className="flex flex-col gap-3 rounded-xl border p-3">
      <p className="text-sm">{t("settings.about")}</p>
      <pre className="max-h-64 overflow-auto rounded-lg bg-muted/40 p-3 font-mono text-[11px] whitespace-pre-wrap">
        {busy ? "…" : raw || "—"}
      </pre>
      <Button asChild>
        <a href="https://cursor.com/settings" target="_blank" rel="noreferrer">
          {t("settings.openPlan")}
        </a>
      </Button>
    </div>
  );
}

type CustomizeKind = "rules" | "commands" | "skills" | "scripts" | "plans";

function CustomizeFiles() {
  const { t } = useI18n();
  const [kind, setKind] = useState<CustomizeKind>("rules");
  const [items, setItems] = useState<{ name: string; path: string; scope: string }[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [draftName, setDraftName] = useState("");
  const editable = kind !== "scripts" && kind !== "plans";

  async function refresh(nextKind = kind) {
    const response = await fetch(`/api/customize?kind=${nextKind}`);
    const body = (await response.json()) as { items?: { name: string; path: string; scope: string }[]; error?: string };
    if (!response.ok) throw new Error(body.error || "fail");
    setItems(body.items ?? []);
  }

  useEffect(() => {
    setSelected(null);
    setContent("");
    setDraftName("");
    void refresh().catch(() => setItems([]));
  }, [kind]);

  async function openFile(filePath: string) {
    if (kind === "scripts" || kind === "plans") {
      window.dispatchEvent(new CustomEvent("cursor-mobile-open-file", { detail: { path: filePath } }));
      return;
    }
    const response = await fetch("/api/customize", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: filePath }),
    });
    const body = (await response.json()) as { content?: string; error?: string };
    if (!response.ok) {
      toast.error(body.error || "fail");
      return;
    }
    setSelected(filePath);
    setContent(body.content ?? "");
  }

  async function saveFile() {
    if (!selected || !editable) return;
    const response = await fetch("/api/customize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: selected, content }),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) toast.error(body.error || "fail");
    else toast.success(t("settings.mcpJsonSaved"));
  }

  async function createFile() {
    if (!editable || !draftName.trim()) return;
    const response = await fetch("/api/customize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ op: "create", kind, name: draftName.trim() }),
    });
    const body = (await response.json()) as { path?: string; content?: string; error?: string };
    if (!response.ok) {
      toast.error(body.error || "fail");
      return;
    }
    toast.success(t("settings.customizeCreated"));
    setDraftName("");
    await refresh();
    if (body.path) {
      setSelected(body.path);
      setContent(body.content ?? "");
    }
  }

  const tabs: { id: CustomizeKind; label: string }[] = [
    { id: "rules", label: t("settings.rules") },
    { id: "commands", label: t("settings.commands") },
    { id: "skills", label: t("settings.skills") },
    { id: "plans", label: t("settings.plans") },
    { id: "scripts", label: t("settings.scripts") },
  ];

  return (
    <div className="flex flex-col gap-2 rounded-xl border p-3">
      <p className="text-sm">{t("settings.customize")}</p>
      <p className="text-xs text-muted-foreground">{t("settings.customizeHint")}</p>
      <div className="flex flex-wrap gap-1">
        {tabs.map((tab) => (
          <Button
            key={tab.id}
            size="sm"
            variant={kind === tab.id ? "secondary" : "ghost"}
            onClick={() => setKind(tab.id)}
          >
            {tab.label}
          </Button>
        ))}
      </div>
      {editable ? (
        <div className="flex min-w-0 items-center gap-1">
          <Input
            value={draftName}
            onChange={(event) => setDraftName(event.target.value)}
            placeholder={t("settings.customizeName")}
            className="h-9 min-w-0 flex-1 text-xs"
          />
          <Button type="button" size="sm" disabled={!draftName.trim()} onClick={() => void createFile()}>
            {t("settings.customizeCreate")}
          </Button>
        </div>
      ) : null}
      <div className="flex max-h-40 flex-col gap-1 overflow-y-auto">
        {items.length === 0 ? (
          <p className="text-xs text-muted-foreground">—</p>
        ) : (
          items.map((item) => (
            <Button
              key={item.path}
              type="button"
              variant={selected === item.path ? "secondary" : "ghost"}
              className="h-auto justify-start px-2 py-1.5 text-left text-xs"
              onClick={() => void openFile(item.path)}
            >
              <span className="truncate">
                {item.scope}:{item.name}
                {kind === "scripts" || kind === "plans" ? ` · ${t("settings.customizeOpenCode")}` : ""}
              </span>
            </Button>
          ))
        )}
      </div>
      {selected && editable ? (
        <>
          <Textarea
            className="min-h-40 w-full font-mono text-xs"
            value={content}
            onChange={(event) => setContent(event.target.value)}
          />
          <Button type="button" onClick={() => void saveFile()}>
            {t("settings.mcpSave")}
          </Button>
        </>
      ) : null}
    </div>
  );
}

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
  const [section, setSection] = useState<
    "app" | "plan" | "customize" | "models" | "mcp" | "integrations" | "diagnostics"
  >("app");
  const [diagnostics, setDiagnostics] = useState<{ at: string; scope: string; message: string }[]>([]);
  const [diagnosticsPath, setDiagnosticsPath] = useState("");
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

  useEffect(() => {
    if (!sheetOpen || section !== "diagnostics") return;
    void fetch("/api/diagnostics", { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json()) as {
          entries?: { at?: string; scope?: string; message?: string }[];
          path?: string;
        };
        setDiagnosticsPath(body.path || "");
        setDiagnostics(
          (body.entries ?? [])
            .map((entry) => ({
              at: entry.at || "",
              scope: entry.scope || "",
              message: entry.message || "",
            }))
            .reverse(),
        );
      })
      .catch(() => {
        setDiagnostics([]);
      });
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
          <SheetDescription>{data?.auth.email || "Cursor Mobile"}</SheetDescription>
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
              ["diagnostics", t("settings.diagnostics")],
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
              <PlanAbout />
            ) : null}
            {section === "customize" ? (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between rounded-xl border px-3 py-3">
                  <div>
                    <p className="text-sm">{t("settings.compact")}</p>
                    <p className="text-xs text-muted-foreground">{t("settings.compactHint")}</p>
                  </div>
                  <Switch
                    checked={Boolean(data?.settings.compactComposer)}
                    onCheckedChange={(checked) => void save({ compactComposer: checked })}
                  />
                </div>
                <div className="flex items-center justify-between rounded-xl border px-3 py-3">
                  <div>
                    <p className="text-sm">{t("settings.yolo")}</p>
                    <p className="text-xs text-muted-foreground">{t("settings.yoloHint")}</p>
                  </div>
                  <Switch
                    checked={data?.settings.yoloMode !== false}
                    onCheckedChange={(checked) => void save({ yoloMode: checked })}
                  />
                </div>
                <div className="flex items-center justify-between rounded-xl border px-3 py-3">
                  <div>
                    <p className="text-sm">{t("settings.sandbox")}</p>
                    <p className="text-xs text-muted-foreground">{t("settings.sandboxHint")}</p>
                  </div>
                  <Switch
                    checked={Boolean(data?.settings.sandbox)}
                    onCheckedChange={(checked) => {
                      void save({ sandbox: checked });
                      void fetch("/api/agent-tools", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ action: "sandbox", enabled: checked }),
                      }).catch(() => undefined);
                    }}
                  />
                </div>
                <div className="flex items-center justify-between rounded-xl border px-3 py-3">
                  <div>
                    <p className="text-sm">{t("settings.worktree")}</p>
                    <p className="text-xs text-muted-foreground">{t("settings.worktreeHint")}</p>
                  </div>
                  <Switch
                    checked={Boolean(data?.settings.worktree)}
                    onCheckedChange={(checked) => void save({ worktree: checked })}
                  />
                </div>
                <CustomizeFiles />
              </div>
            ) : null}
            {section === "models" ? (
              <div className="flex flex-col gap-2">
                <p className="text-xs text-muted-foreground">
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
                    <p className="text-xs text-muted-foreground">
                      {t("settings.githubAs", { user: github.user || "" })}
                    </p>
                    <Button variant="outline" onClick={() => void githubAction("github-disconnect")}>
                      {t("settings.disconnect")}
                    </Button>
                  </>
                ) : (
                  <>
                    <p className="text-xs text-muted-foreground">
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
            {section === "diagnostics" ? (
              <div className="flex flex-col gap-3">
                <p className="text-xs text-muted-foreground">{t("settings.diagnosticsHint")}</p>
                {diagnosticsPath ? (
                  <p className="wrap-anywhere font-mono text-[11px] text-muted-foreground">{diagnosticsPath}</p>
                ) : null}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="self-start"
                  disabled={diagnostics.length === 0}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(JSON.stringify(diagnostics, null, 2));
                      toast.success(t("settings.diagnosticsCopied"));
                    } catch {
                      toast.error(t("files.copyFail"));
                    }
                  }}
                >
                  {t("settings.diagnosticsCopy")}
                </Button>
                {diagnostics.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("settings.diagnosticsEmpty")}</p>
                ) : (
                  <div className="flex max-h-80 flex-col gap-2 overflow-y-auto">
                    {diagnostics.map((entry, index) => (
                      <div key={`${entry.at}-${index}`} className="rounded-xl border px-3 py-2">
                        <p className="text-[11px] text-muted-foreground">
                          {entry.at} · {entry.scope}
                        </p>
                        <p className="mt-1 wrap-anywhere text-xs">{entry.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
