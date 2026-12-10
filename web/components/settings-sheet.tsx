"use client";

import { SettingsIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { clearAuthCache, writeAuthCache } from "@/lib/auth-cache";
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
import { Spinner } from "@/components/ui/spinner";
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

type UsagePayload = {
  plan?: string;
  usedPercent?: number;
  resetsAt?: string;
  period?: string;
  payAsYouGo?: { mode?: string } | string;
  status?: string;
  partialFailure?: string | null;
};

function paygLabel(value: UsagePayload["payAsYouGo"], t: (key: "settings.usagePaygOn" | "settings.usagePaygOff") => string) {
  const mode = !value ? "" : typeof value === "string" ? value : value.mode || "";
  if (mode === "enabled" || mode === "on") return t("settings.usagePaygOn");
  if (mode === "disabled" || mode === "off" || mode === "unknown" || !mode) return t("settings.usagePaygOff");
  return mode;
}

const USAGE_CACHE_KEY = "cursor-mobile:plan-usage-cache";

function readUsageCache(): UsagePayload | null {
  try {
    const raw = sessionStorage.getItem(USAGE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UsagePayload;
    if (!parsed || typeof parsed !== "object") return null;
    if (!parsed.plan && typeof parsed.usedPercent !== "number") return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeUsageCache(value: UsagePayload) {
  try {
    sessionStorage.setItem(USAGE_CACHE_KEY, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

let usagePrefetch: Promise<UsagePayload | null> | null = null;

/** Warm sessionStorage so Plan tab can paint used% immediately. */
function prefetchPlanUsage() {
  if (usagePrefetch) return usagePrefetch;
  usagePrefetch = (async () => {
    try {
      const ac = new AbortController();
      const timer = window.setTimeout(() => ac.abort(), 20_000);
      const usageRes = await fetch("/api/agent-tools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "usage" }),
        signal: ac.signal,
      });
      window.clearTimeout(timer);
      const body = (await usageRes.json()) as { usage?: UsagePayload };
      const next = body.usage;
      if (next && (next.plan || typeof next.usedPercent === "number")) {
        writeUsageCache(next);
        return next;
      }
    } catch {
      /* keep prior cache */
    } finally {
      usagePrefetch = null;
    }
    return readUsageCache();
  })();
  return usagePrefetch;
}

function PlanAbout({ active = true }: { active?: boolean }) {
  const { t } = useI18n();
  const [usage, setUsage] = useState<UsagePayload | null>(() => readUsageCache());
  const [planFallback, setPlanFallback] = useState("");
  const [raw, setRaw] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(() => Boolean(readUsageCache()));

  async function loadUsage() {
    setBusy(true);
    setError("");
    const ac = new AbortController();
    const TIMEOUT_MS = 20_000;
    try {
      // Promise.race so Android WebView cannot stick forever if AbortController is flaky.
      const usageRes = await Promise.race([
        fetch("/api/agent-tools", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "usage" }),
          signal: ac.signal,
        }),
        new Promise<never>((_, reject) => {
          window.setTimeout(() => {
            ac.abort();
            reject(new DOMException("Timeout", "AbortError"));
          }, TIMEOUT_MS);
        }),
      ]);
      const body = (await usageRes.json()) as {
        usage?: UsagePayload;
        raw?: string;
        error?: string;
        ok?: boolean;
      };
      if (!usageRes.ok) throw new Error(body.error || t("settings.usageFail"));
      const next = body.usage;
      if (next && (next.plan || typeof next.usedPercent === "number")) {
        setUsage(next);
        writeUsageCache(next);
        const fail =
          typeof next.partialFailure === "string" &&
          next.partialFailure &&
          next.partialFailure !== "Internal error"
            ? next.partialFailure
            : "";
        setRaw(fail);
        setError("");
      } else {
        setRaw(body.raw || body.error || "");
        setUsage((current) => current);
        if (!readUsageCache()) setError(body.error || t("settings.usageFail"));
      }
    } catch (err) {
      const aborted =
        (err instanceof DOMException && err.name === "AbortError") ||
        (err instanceof Error && /timeout|abort/i.test(err.message));
      const hasCache = Boolean(usage || readUsageCache());
      if (aborted && hasCache) {
        // Keep cached Pro+/% visible — do not paint a red timeout over it.
        setError("");
      } else {
        setError(
          aborted
            ? t("settings.usageTimeout")
            : err instanceof Error
              ? err.message
              : t("settings.usageFail"),
        );
      }
    } finally {
      setBusy(false);
      setLoadedOnce(true);
    }

    // Soft fill plan name from about — never block the usage UI.
    void fetch("/api/agent-tools", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "about" }),
    })
      .then(async (aboutRes) => {
        const aboutBody = (await aboutRes.json().catch(() => ({}))) as {
          about?: { subscriptionTier?: string };
        };
        const tier = aboutBody.about?.subscriptionTier?.trim() || "";
        if (!tier) return;
        setPlanFallback(tier);
        setUsage((current) => {
          if (!current) return { plan: tier };
          if (current.plan) return current;
          const merged = { ...current, plan: tier };
          writeUsageCache(merged);
          return merged;
        });
      })
      .catch(() => undefined);
  }

  useEffect(() => {
    // Paint cache immediately whenever the Plan tab (or sheet) becomes active.
    const cached = readUsageCache();
    if (cached) {
      setUsage(cached);
      setLoadedOnce(true);
    }
    if (!active) return;
    void loadUsage();
  }, [active]);

  const percent = Math.max(0, Math.min(100, Number(usage?.usedPercent ?? 0)));
  const resetLabel = usage?.resetsAt
    ? new Date(usage.resetsAt).toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
  const showLoading = busy && !usage && !loadedOnce;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 rounded-xl border p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium">{t("settings.about")}</p>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy}
            className="gap-1.5"
            onClick={() => void loadUsage()}
          >
            {busy ? <Spinner className="size-3.5" /> : null}
            {t("settings.usageRefresh")}
          </Button>
        </div>
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
        {showLoading ? (
          <div className="flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-4 text-sm text-muted-foreground">
            <Spinner className="size-4" />
            {t("settings.usageLoading")}
          </div>
        ) : usage ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="text-muted-foreground">{t("settings.usagePlan")}</span>
              <span className="text-base font-semibold">{usage.plan || planFallback || "—"}</span>
            </div>
            {typeof usage.usedPercent === "number" ? (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="text-muted-foreground">{t("settings.usageUsed")}</span>
                  <span className="text-lg font-semibold tabular-nums">{percent.toFixed(1)}%</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-sky-500 transition-[width]"
                    style={{ width: `${percent}%` }}
                  />
                </div>
                {usage.period ? (
                  <p className="text-[11px] text-muted-foreground">
                    {t("settings.usagePeriod")}: {usage.period}
                  </p>
                ) : null}
              </div>
            ) : null}
            {usage.resetsAt ? (
              <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                <span>{t("settings.usageReset")}</span>
                <span className="text-right">{resetLabel}</span>
              </div>
            ) : null}
            <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
              <span>{t("settings.usagePayg")}</span>
              <span>{paygLabel(usage.payAsYouGo, t)}</span>
            </div>
            {raw ? <p className="text-[11px] text-amber-500">{raw}</p> : null}
          </div>
        ) : (
          <pre className="max-h-40 overflow-auto rounded-lg bg-muted/40 p-3 font-mono text-[11px] whitespace-pre-wrap">
            {raw || "—"}
          </pre>
        )}
        <Button asChild>
          <a href="https://cursor.com/settings" target="_blank" rel="noreferrer">
            {t("settings.openPlan")}
          </a>
        </Button>
      </div>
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
  onSignIn,
  showTrigger = true,
  models = [],
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onLoggedOut?: () => void;
  onSignIn?: () => void;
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
  const [logoutBusy, setLogoutBusy] = useState(false);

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
    // Warm plan usage before the user opens the Plan tab.
    void prefetchPlanUsage();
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
    if (logoutBusy) return;
    setLogoutBusy(true);
    try {
      const response = await fetch("/api/setup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
      const body = (await response.json().catch(() => null)) as
        | { ok?: boolean; auth?: { loggedIn?: boolean; email?: string | null } }
        | null;
      if (!response.ok || body?.ok === false) {
        toast.error(t("settings.logoutFail"));
        return;
      }
      // Clear workspace session only — never stop the Next.js server.
      await fetch("/api/workspace", { method: "DELETE" }).catch(() => undefined);
      const loggedOutAuth = { loggedIn: false, email: null as string | null };
      clearAuthCache();
      writeAuthCache({
        loggedIn: false,
        email: null,
        version: data?.version ?? null,
        installed: true,
        containerAcknowledged: true,
      });
      if (data) {
        patchSettings({ ...data, auth: loggedOutAuth });
      } else {
        clearSettingsCache();
      }
      setData((current) =>
        current
          ? { ...current, auth: loggedOutAuth }
          : current,
      );
      setSheetOpen(false);
      onLoggedOut?.();
    } catch {
      toast.error(t("settings.logoutFail"));
    } finally {
      setLogoutBusy(false);
    }
  }

  const loggedIn = Boolean(data?.auth.loggedIn && data?.auth.email);
  const email = loggedIn ? data!.auth.email! : t("settings.title");
  const initial = loggedIn ? data!.auth.email!.slice(0, 1).toUpperCase() : "C";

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
          <SheetDescription>{loggedIn ? data!.auth.email! : t("launcher.signIn")}</SheetDescription>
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
                {loggedIn ? (
                  <Button variant="destructive" disabled={logoutBusy} onClick={() => void logout()}>
                    {logoutBusy ? <Spinner className="size-4" /> : null}
                    {t("settings.logout")}
                  </Button>
                ) : (
                  <Button
                    disabled={logoutBusy}
                    onClick={() => {
                      setSheetOpen(false);
                      onSignIn?.();
                    }}
                  >
                    {t("launcher.signIn")}
                  </Button>
                )}
              </>
            ) : null}
            <div className={section === "plan" ? "flex flex-col" : "hidden"}>
              <PlanAbout active={sheetOpen && section === "plan"} />
            </div>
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
