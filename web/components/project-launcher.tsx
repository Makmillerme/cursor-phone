"use client";

import { FolderGit2Icon, FolderOpenIcon, TerminalSquareIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { CursorWordmark } from "@/components/cursor-mark";
import { useI18n } from "@/components/i18n-provider";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

type Mode = "home" | "clone" | "ssh";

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
}: {
  onReady: (label: string) => void;
  onOpenSettings: () => void;
}) {
  const { t } = useI18n();
  const [mode, setMode] = useState<Mode>("home");
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const pickingRef = useRef(false);
  const [email, setEmail] = useState<string | null>(null);
  const [cloneUrl, setCloneUrl] = useState("");
  const [cloneParent, setCloneParent] = useState("");
  const [sshUser, setSshUser] = useState("");
  const [sshHost, setSshHost] = useState("");
  const [sshPort, setSshPort] = useState("22");
  const [sshIdentity, setSshIdentity] = useState("");
  const [sshCwd, setSshCwd] = useState("");

  useEffect(() => {
    void fetch("/api/setup", { cache: "no-store" })
      .then((response) => response.json())
      .then((body: { auth?: { email?: string | null }; suggestion?: string }) => {
        setEmail(body.auth?.email ?? null);
      })
      .catch(() => undefined);
    void fetch("/api/workspace", { cache: "no-store" })
      .then((response) => response.json())
      .then((body: { suggestion?: string }) => {
        if (body.suggestion) setCloneParent(body.suggestion);
      })
      .catch(() => undefined);
  }, []);

  async function openProject() {
    if (pickingRef.current) return;
    pickingRef.current = true;
    setPicking(true);
    try {
      const pick = await fetch("/api/workspace/pick", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const picked = (await pick.json()) as { path?: string | null; cancelled?: boolean; error?: string };
      if (!pick.ok) throw new Error(picked.error || t("launcher.dialogFail"));
      if (picked.cancelled || !picked.path) return;
      const response = await fetch("/api/workspace", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ path: picked.path }),
      });
      const body = (await response.json()) as { label?: string; workspace?: string; error?: string };
      if (!response.ok || !body.workspace) throw new Error(body.error || t("launcher.openFail"));
      onReady(body.label || body.workspace);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("launcher.openError"));
    } finally {
      pickingRef.current = false;
      setPicking(false);
    }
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
        <h1 className="font-mono text-base font-semibold">{t("launcher.clone")}</h1>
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
        <h1 className="font-mono text-base font-semibold">{t("launcher.ssh")}</h1>
        <p className="mt-1 font-mono text-xs text-muted-foreground">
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

  return (
    <div className="relative z-10 mx-auto flex w-full max-w-lg min-h-0 flex-1 flex-col overflow-y-auto bg-background px-4 py-6 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            <CursorWordmark markClassName="size-6 shrink-0" />
          </h1>
          <div className="mt-1 flex items-center gap-2 font-mono text-xs text-muted-foreground">
            <span>{email ? "Pro+" : t("launcher.account")}</span>
            <span>·</span>
            <Button type="button" variant="link" className="h-auto p-0 text-sky-400" onClick={onOpenSettings}>
              {t("launcher.settings")}
            </Button>
          </div>
        </div>
      </div>

      <div className="mt-8 flex flex-col gap-3">
        <LauncherAction
          icon={<FolderOpenIcon className="size-5 shrink-0" />}
          label={t("launcher.open")}
          disabled={picking}
          onClick={() => void openProject()}
        />
        <LauncherAction
          icon={<FolderGit2Icon className="size-5 shrink-0" />}
          label={t("launcher.clone")}
          onClick={() => setMode("clone")}
        />
        <LauncherAction
          icon={<TerminalSquareIcon className="size-5 shrink-0" />}
          label={t("launcher.ssh")}
          onClick={() => setMode("ssh")}
        />
      </div>
    </div>
  );
}
