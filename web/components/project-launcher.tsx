"use client";

import { FolderGit2Icon, FolderOpenIcon, SettingsIcon, TerminalSquareIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { CursorWordmark } from "@/components/cursor-mark";
import { useI18n } from "@/components/i18n-provider";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { readAuthCache, writeAuthCache } from "@/lib/auth-cache";

type Mode = "home" | "clone" | "ssh";

type SetupInfo = {
  installed: boolean;
  version: string | null;
  auth: { loggedIn: boolean; email: string | null };
  container: { acknowledged: boolean; message: string };
  ready: boolean;
};

type UpdateInfo = {
  current: string | null;
  latest: string | null;
  available: boolean;
};

async function readSse(
  response: Response,
  onOut: (text: string) => void,
  onProgress?: (value: number) => void,
  onUrl?: (url: string) => void,
): Promise<{ code: number; auth?: SetupInfo["auth"] }> {
  const reader = response.body?.getReader();
  if (!reader) return { code: 1 };
  const decoder = new TextDecoder();
  let carry = "";
  let done: { code: number; auth?: SetupInfo["auth"] } = { code: 1 };
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    carry += decoder.decode(chunk.value, { stream: true });
    const parts = carry.split("\n\n");
    carry = parts.pop() ?? "";
    for (const part of parts) {
      const line = part.split("\n").find((row) => row.startsWith("data: "));
      if (!line) continue;
      try {
        const body = JSON.parse(line.slice(6)) as {
          type?: string;
          text?: string;
          url?: string;
          code?: number;
          value?: number;
          auth?: SetupInfo["auth"];
        };
        if (body.type === "out" && body.text) onOut(body.text);
        if (body.type === "url" && typeof body.url === "string" && body.url) onUrl?.(body.url);
        if (body.type === "progress" && typeof body.value === "number") onProgress?.(body.value);
        if (body.type === "done") done = { code: body.code ?? 1, auth: body.auth };
      } catch {
        // ignore
      }
    }
  }
  return done;
}

function firstHttpUrl(text: string) {
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  return match?.[0]?.replace(/[),.;]+$/, "") ?? null;
}

function LauncherAction({
  icon,
  label,
  disabled,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      disabled={disabled}
      onClick={onClick}
      className="h-auto w-full justify-start gap-3 rounded-xl px-4 py-4 text-left font-medium"
    >
      {icon}
      {label}
    </Button>
  );
}

export function ProjectLauncher({
  onReady,
  onOpenSettings,
  onBrowseLocal,
  signInRequest = 0,
}: {
  onReady: (label: string) => void;
  onOpenSettings: () => void;
  onBrowseLocal: () => void;
  signInRequest?: number;
}) {
  const { t } = useI18n();
  const [mode, setMode] = useState<Mode>("home");
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<SetupInfo | null>(() => {
    const cached = readAuthCache();
    if (!cached?.loggedIn || !cached.email) return null;
    return {
      installed: cached.installed,
      version: cached.version,
      auth: { loggedIn: true, email: cached.email },
      container: { acknowledged: cached.containerAcknowledged, message: "" },
      ready: Boolean(cached.installed && cached.containerAcknowledged),
    };
  });
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [cliBusy, setCliBusy] = useState<"check" | "install" | "update" | null>(null);
  const [progress, setProgress] = useState(0);
  const [loginBusy, setLoginBusy] = useState(false);
  const [cloneUrl, setCloneUrl] = useState("");
  const [cloneParent, setCloneParent] = useState("");
  const [sshUser, setSshUser] = useState("");
  const [sshHost, setSshHost] = useState("");
  const [sshPort, setSshPort] = useState("22");
  const [sshIdentity, setSshIdentity] = useState("");
  const [sshCwd, setSshCwd] = useState("");
  const email = info?.auth.email ?? null;
  const loggedIn = Boolean(info?.auth.loggedIn && email);

  function rememberAuth(body: SetupInfo) {
    writeAuthCache({
      loggedIn: Boolean(body.auth.loggedIn && body.auth.email),
      email: body.auth.email,
      version: body.version,
      installed: body.installed,
      containerAcknowledged: body.container.acknowledged,
    });
  }

  async function refreshSetup(opts?: { fresh?: boolean }) {
    const url = opts?.fresh ? "/api/setup?fresh=1" : "/api/setup";
    const response = await fetch(url, { cache: "no-store" });
    const body = (await response.json()) as SetupInfo;
    const keep =
      Boolean(info?.auth.loggedIn && info.auth.email) && !body.auth.loggedIn && !body.auth.email;
    if (!keep) {
      rememberAuth(body);
      setInfo(body);
      return body;
    }
    return info!;

  }

  useEffect(() => {
    void refreshSetup().catch(() => undefined);
    void fetch("/api/workspace", { cache: "no-store" })
      .then((response) => response.json())
      .then((body: { suggestion?: string }) => {
        setCloneParent(body.suggestion || "/root/Project");
      })
      .catch(() => setCloneParent("/root/Project"));
  }, []);

  useEffect(() => {
    if (!signInRequest) return;
    void loginAndOpenBrowser();
    // loginAndOpenBrowser is stable enough for a bump-driven trigger
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signInRequest]);

  useEffect(() => {
    const sync = () => {
      if (document.visibilityState && document.visibilityState !== "visible") return;
      void refreshSetup().catch(() => undefined);
    };
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pageshow", sync);
    return () => {
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pageshow", sync);
    };
  }, []);

  useEffect(() => {
    if (!loginBusy) return;
    let stopped = false;
    const tick = async () => {
      const body = await refreshSetup({ fresh: true }).catch(() => null);
      if (stopped || !body?.auth.loggedIn) return;
      setLoginBusy(false);
    };
    void tick();
    const timer = window.setInterval(() => {
      void tick();
    }, 2000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [loginBusy]);

  useEffect(() => {
    if (!cliBusy) return;
    const timer = setInterval(() => {
      setProgress((current) => (current >= 90 ? current : Math.min(90, current + 4)));
    }, 500);
    return () => clearInterval(timer);
  }, [cliBusy]);

  async function installCli(mode: "install" | "update") {
    setBusy(true);
    setCliBusy(mode);
    setProgress(8);
    try {
      const response = await fetch("/api/setup/install", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const result = await readSse(response, () => undefined, (value) => setProgress(value));
      setProgress(100);
      if (result.code !== 0) toast.error(t("setup.installFail"));
      else toast.success(mode === "update" ? t("setup.updated") : t("setup.installedOk"));
      setUpdate(null);
      await refreshSetup();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("setup.installError"));
    } finally {
      setCliBusy(null);
      setBusy(false);
    }
  }

  async function checkUpdate() {
    setBusy(true);
    setCliBusy("check");
    setProgress(12);
    try {
      const response = await fetch("/api/setup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "check-update" }),
      });
      const body = (await response.json()) as UpdateInfo & { error?: string };
      if (!response.ok) throw new Error(body.error || t("setup.checkFail"));
      setUpdate(body);
      setProgress(100);
      if (!body.latest) toast.error(t("setup.latestFail"));
      else if (!body.available) toast.success(t("setup.upToDate"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("setup.checkFail"));
    } finally {
      setCliBusy(null);
      setBusy(false);
    }
  }

  async function ackContainer() {
    setBusy(true);
    try {
      await fetch("/api/setup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "ack-container" }),
      });
      await refreshSetup();
    } finally {
      setBusy(false);
    }
  }

  function openLoginUrl(url: string) {
    try {
      window.open(url, "_blank", "noopener,noreferrer");
    } catch {
      // Termux/Chrome already got the URL from the server openExternalUrl path.
    }
  }

  async function loginAndOpenBrowser() {
    if (loginBusy) return;
    setLoginBusy(true);
    let opened = false;
    const onLoginUrl = (url: string) => {
      if (opened) return;
      opened = true;
      openLoginUrl(url);
    };
    try {
      const response = await fetch("/api/setup/login", { method: "POST" });
      const result = await readSse(
        response,
        (text) => {
          const url = firstHttpUrl(text);
          if (url) onLoginUrl(url);
        },
        undefined,
        onLoginUrl,
      );
      if (result.auth?.loggedIn) {
        setInfo((current) =>
          current
            ? {
            ...current,
            auth: result.auth!,
            ready: Boolean(current.installed && current.container.acknowledged && result.auth?.loggedIn),
          }
            : current,
        );
        toast.success(t("setup.loggedIn", { email: result.auth.email || "" }));
      } else if (result.code !== 0) {
        toast.error(t("setup.loginFail"));
      }
      await refreshSetup({ fresh: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("setup.loginError"));
      await refreshSetup({ fresh: true }).catch(() => undefined);
    } finally {
      setLoginBusy(false);
    }
  }

  function requireReady(action: () => void) {
    if (!info?.installed) {
      toast.message(t("setup.notFound"));
      return;
    }
    if (!info.auth.loggedIn) {
      toast.message(t("launcher.signIn"));
      return;
    }
    action();
  }

  async function cloneRepo() {
    setBusy(true);
    try {
      const response = await fetch("/api/workspace/clone", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: cloneUrl, parent: cloneParent }),
      });
      const body = (await response.json()) as { label?: string; workspace?: string; error?: string };
      if (!response.ok || !body.workspace) throw new Error(body.error || t("launcher.cloneFail"));
      onReady(body.label || body.workspace);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("launcher.cloneError"));
    } finally {
      setBusy(false);
    }
  }

  async function connectSsh() {
    setBusy(true);
    try {
      const response = await fetch("/api/workspace", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "ssh",
          user: sshUser,
          host: sshHost,
          port: Number(sshPort) || 22,
          identity: sshIdentity || null,
          cwd: sshCwd,
        }),
      });
      const body = (await response.json()) as { label?: string; error?: string };
      if (!response.ok) throw new Error(body.error || t("launcher.sshFail"));
      onReady(body.label || `${sshUser}@${sshHost}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("launcher.sshError"));
    } finally {
      setBusy(false);
    }
  }

  if (mode === "clone") {
    return (
      <div className="mx-auto flex w-full max-w-lg min-h-0 flex-1 flex-col overflow-y-auto bg-background px-4 py-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <h1 className="text-base font-semibold">{t("launcher.clone")}</h1>
        <div className="mt-4 flex flex-col gap-2">
          <Input value={cloneUrl} onChange={(e) => setCloneUrl(e.target.value)} placeholder="https://github.com/org/repo.git" className="font-mono" />
          <Input value={cloneParent} onChange={(e) => setCloneParent(e.target.value)} placeholder={t("launcher.cloneParent")} className="font-mono" />
          <Button type="button" disabled={busy || !cloneUrl || !cloneParent} onClick={() => void cloneRepo()}>
            {busy ? <Spinner /> : t("launcher.cloneAction")}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setMode("home")}>
            {t("launcher.back")}
          </Button>
        </div>
      </div>
    );
  }

  if (mode === "ssh") {
    return (
      <div className="mx-auto flex w-full max-w-lg min-h-0 flex-1 flex-col overflow-y-auto bg-background px-4 py-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <h1 className="text-base font-semibold">{t("launcher.ssh")}</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          {t("launcher.sshHint")}
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <Input value={sshUser} onChange={(e) => setSshUser(e.target.value)} placeholder={t("launcher.sshUser")} className="font-mono" />
          <Input value={sshHost} onChange={(e) => setSshHost(e.target.value)} placeholder={t("launcher.sshHost")} className="font-mono" />
          <Input value={sshPort} onChange={(e) => setSshPort(e.target.value)} placeholder={t("launcher.sshPort")} className="font-mono" />
          <Input value={sshIdentity} onChange={(e) => setSshIdentity(e.target.value)} placeholder={t("launcher.keyPath")} className="font-mono" />
          <Input value={sshCwd} onChange={(e) => setSshCwd(e.target.value)} placeholder="/home/user/project" className="font-mono" />
          <Button type="button" disabled={busy || !sshUser || !sshHost || !sshCwd} onClick={() => void connectSsh()}>
            {busy ? <Spinner /> : t("launcher.connect")}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setMode("home")}>
            {t("launcher.back")}
          </Button>
        </div>
      </div>
    );
  }

  const versionLabel = info?.version || t("setup.versionNa");
  const cliCaption = !info
    ? t("setup.checking")
    : !info.installed
      ? t("setup.notFound")
      : update?.available && update.latest
        ? t("setup.installedAvailable", { version: versionLabel, latest: update.latest })
        : update && !update.available
          ? t("setup.installedLatest", { version: versionLabel })
          : t("setup.installed", { version: versionLabel });
  const initial = (email?.[0] || "?").toUpperCase();

  return (
    <div className="relative z-10 mx-auto flex w-full max-w-lg min-h-0 flex-1 flex-col overflow-y-auto bg-background px-4 py-6 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <div className="flex flex-col gap-4">
        <h1 className="text-lg font-semibold tracking-tight">
          <CursorWordmark markClassName="size-6 shrink-0" />
        </h1>

        <Button
          type="button"
          variant="ghost"
          disabled={loginBusy}
          onClick={() => {
            if (loggedIn) onOpenSettings();
            else void loginAndOpenBrowser();
          }}
          className="h-auto w-full justify-start gap-3 rounded-xl bg-white px-3 py-2.5 text-left text-black hover:bg-white hover:text-black aria-expanded:bg-white aria-expanded:text-black dark:bg-white dark:text-black dark:hover:bg-white dark:hover:text-black dark:aria-expanded:bg-white dark:aria-expanded:text-black"
        >
          <span className="flex size-8 items-center justify-center rounded-full bg-neutral-200 text-xs font-semibold">
            {loginBusy ? <Spinner className="size-4" /> : loggedIn ? initial : "C"}
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-medium">
            {loggedIn ? email : t("launcher.signIn")}
          </span>
          {loggedIn ? <SettingsIcon className="size-4 shrink-0 text-neutral-700" /> : null}
        </Button>
        <div className="rounded-xl border bg-card p-3">
          <p className="text-xs text-muted-foreground">{t("setup.cliLabel")}</p>
          <p className="mt-1 text-sm">{cliCaption}</p>
          {cliBusy ? (
            <div className="mt-3 flex flex-col gap-2">
              <Progress
                value={progress}
                aria-label={t("setup.progress")}
                className="h-2 bg-white/15 [&_[data-slot=progress-indicator]]:bg-white"
              />
              <p className="text-[11px] text-muted-foreground">
                {cliBusy === "check"
                  ? t("setup.checking")
                  : cliBusy === "update"
                    ? t("setup.updating")
                    : t("setup.installing")}
              </p>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {!info?.installed ? (
                <Button size="sm" disabled={busy} onClick={() => void installCli("install")}>
                  {t("setup.install")}
                </Button>
              ) : update?.available ? (
                <Button size="sm" disabled={busy} onClick={() => void installCli("update")}>
                  {t("setup.update")}
                </Button>
              ) : (
                <Button size="sm" variant="secondary" disabled={busy || !info} onClick={() => void checkUpdate()}>
                  {t("setup.check")}
                </Button>
              )}
            </div>
          )}
        </div>

        {info && !info.container.acknowledged ? (
          <div className="rounded-xl border bg-card p-3">
            <p className="text-xs text-muted-foreground">{t("setup.containerLabel")}</p>
            <p className="mt-1 text-sm">{info.container.message}</p>
            <Button
              className="mt-3"
              size="sm"
              disabled={busy || !info.installed}
              onClick={() => void ackContainer()}
            >
              {t("setup.next")}
            </Button>
          </div>
        ) : null}
      </div>

      <div className="mt-8 flex flex-col gap-3">
        <LauncherAction
          icon={<FolderOpenIcon className="size-5 shrink-0" />}
          label={t("launcher.open")}
          onClick={() => requireReady(onBrowseLocal)}
        />
        <LauncherAction
          icon={<FolderGit2Icon className="size-5 shrink-0" />}
          label={t("launcher.clone")}
          onClick={() => requireReady(() => setMode("clone"))}
        />
        <LauncherAction
          icon={<TerminalSquareIcon className="size-5 shrink-0" />}
          label={t("launcher.ssh")}
          onClick={() => requireReady(() => setMode("ssh"))}
        />
      </div>
    </div>
  );
}
