"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";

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
          code?: number;
          value?: number;
          auth?: SetupInfo["auth"];
        };
        if (body.type === "out" && body.text) onOut(body.text);
        if (body.type === "progress" && typeof body.value === "number") onProgress?.(body.value);
        if (body.type === "done") done = { code: body.code ?? 1, auth: body.auth };
      } catch {
        // ignore
      }
    }
  }
  return done;
}

export function SetupWizard({ onReady }: { onReady: () => void }) {
  const { t } = useI18n();
  const [info, setInfo] = useState<SetupInfo | null>(null);
  const [log, setLog] = useState("");
  const [busy, setBusy] = useState(false);
  const [cliBusy, setCliBusy] = useState<"check" | "install" | "update" | null>(null);
  const [progress, setProgress] = useState(0);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);

  async function refresh() {
    const response = await fetch("/api/setup", { cache: "no-store" });
    const body = (await response.json()) as SetupInfo;
    setInfo(body);
    if (body.ready) onReady();
    return body;
  }

  useEffect(() => {
    void refresh().catch(() => toast.error(t("setup.readFail")));
  }, []);

  useEffect(() => {
    if (!cliBusy) return;
    const timer = setInterval(() => {
      setProgress((current) => (current >= 90 ? current : Math.min(90, current + 4)));
    }, 500);
    return () => clearInterval(timer);
  }, [cliBusy]);

  async function install(mode: "install" | "update") {
    setBusy(true);
    setCliBusy(mode);
    setProgress(8);
    setLog("");
    try {
      const response = await fetch("/api/setup/install", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const result = await readSse(
        response,
        () => undefined,
        (value) => setProgress(value),
      );
      setProgress(100);
      if (result.code !== 0) toast.error(t("setup.installFail"));
      else toast.success(mode === "update" ? t("setup.updated") : t("setup.installedOk"));
      setUpdate(null);
      await refresh();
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

  async function login() {
    setBusy(true);
    setLog("");
    try {
      const response = await fetch("/api/setup/login", { method: "POST" });
      const result = await readSse(response, (text) => setLog((current) => current + text));
      if (!result.auth?.loggedIn && result.code !== 0) {
        toast.error(t("setup.loginFail"));
      }
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("setup.loginError"));
    } finally {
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
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  if (!info) {
    return (
      <div className="mx-auto flex w-full max-w-lg flex-1 items-center justify-center bg-background">
        <Spinner />
      </div>
    );
  }

  const step = !info.installed ? 1 : !info.container.acknowledged ? 2 : !info.auth.loggedIn ? 3 : 4;
  const versionLabel = info.version || t("setup.versionNa");
  const cliCaption = !info.installed
    ? t("setup.notFound")
    : update?.available && update.latest
      ? t("setup.installedAvailable", { version: versionLabel, latest: update.latest })
      : update && !update.available
        ? t("setup.installedLatest", { version: versionLabel })
        : t("setup.installed", { version: versionLabel });

  return (
    <div className="mx-auto flex w-full max-w-lg min-h-0 flex-1 flex-col overflow-hidden bg-background">
      <div className="flex flex-col gap-2 border-b px-4 py-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <p className="font-mono text-xs text-muted-foreground">{t("setup.kicker")}</p>
        <h1 className="font-mono text-base font-semibold">{t("setup.title")}</h1>
        <p className="font-mono text-xs text-muted-foreground">
          {t("setup.step", { step: Math.min(step, 3) })}
        </p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
        <div className="rounded-xl border bg-card p-4">
          <p className="font-mono text-xs text-muted-foreground">{t("setup.cliLabel")}</p>
          <p className="mt-1 font-mono text-sm">{cliCaption}</p>
          {cliBusy ? (
            <div className="mt-3 flex flex-col gap-2">
              <Progress
                value={progress}
                aria-label={t("setup.progress")}
                className="h-2 bg-white/15 [&_[data-slot=progress-indicator]]:bg-white"
              />
              <p className="font-mono text-[11px] text-muted-foreground">
                {cliBusy === "check"
                  ? t("setup.checking")
                  : cliBusy === "update"
                    ? t("setup.updating")
                    : t("setup.installing")}
              </p>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {!info.installed ? (
                <Button disabled={busy} onClick={() => void install("install")}>
                  {t("setup.install")}
                </Button>
              ) : update?.available ? (
                <Button disabled={busy} onClick={() => void install("update")}>
                  {t("setup.update")}
                </Button>
              ) : (
                <Button variant="secondary" disabled={busy} onClick={() => void checkUpdate()}>
                  {t("setup.check")}
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="rounded-xl border bg-card p-4">
          <p className="font-mono text-xs text-muted-foreground">{t("setup.containerLabel")}</p>
          <p className="mt-1 font-mono text-sm">{info.container.message}</p>
          <Button
            className="mt-3"
            variant={info.container.acknowledged ? "secondary" : "default"}
            disabled={busy || !info.installed || info.container.acknowledged}
            onClick={() => void ackContainer()}
          >
            {info.container.acknowledged ? t("setup.accepted") : t("setup.next")}
          </Button>
        </div>

        <div className="rounded-xl border bg-card p-4">
          <p className="font-mono text-xs text-muted-foreground">{t("setup.accountLabel")}</p>
          <p className="mt-1 font-mono text-sm">
            {info.auth.loggedIn ? t("setup.loggedIn", { email: info.auth.email || "" }) : t("setup.needLogin")}
          </p>
          <Button
            className="mt-3"
            disabled={busy || !info.installed || !info.container.acknowledged || info.auth.loggedIn}
            onClick={() => void login()}
          >
            {t("setup.login")}
          </Button>
        </div>

        {log ? (
          <pre className="max-h-48 overflow-auto rounded-xl border bg-muted/30 p-3 font-mono text-[11px] whitespace-pre-wrap">
            {log}
          </pre>
        ) : null}
      </div>
    </div>
  );
}
