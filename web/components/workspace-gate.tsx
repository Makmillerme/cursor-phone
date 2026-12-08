"use client";

import { ChevronLeftIcon, FolderIcon, FolderOpenIcon, HardDriveIcon, ShieldIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";

type BrowseItem = { name: string; kind: "dir"; absolute: string };

type BrowseState = {
  path: string;
  absolute: string;
  parent: string | null;
  name: string;
  items: BrowseItem[];
};

function detectPlatform() {
  if (typeof navigator === "undefined") return "pc" as const;
  const ua = navigator.userAgent || "";
  if (/Android/i.test(ua)) return "android" as const;
  return "pc" as const;
}

export function WorkspaceGate({ onReady }: { onReady: (workspace: string) => void }) {
  const { t } = useI18n();
  const platform = useMemo(() => detectPlatform(), []);
  const [directory, setDirectory] = useState<BrowseState | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [picking, setPicking] = useState(false);
  const [storageOk, setStorageOk] = useState(platform !== "android");

  async function load(target?: string | null) {
    setLoading(true);
    try {
      const query = target === undefined ? "" : `?path=${encodeURIComponent(target ?? "")}`;
      const response = await fetch(`/api/workspace/browse${query}`, { cache: "no-store" });
      const body = (await response.json()) as BrowseState & { error?: string };
      if (!response.ok) throw new Error(body.error || t("files.openFail"));
      setDirectory(body);
      setDraft(body.absolute || body.path || "");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("files.openFail"));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (platform === "android") {
      const granted =
        window.localStorage.getItem("cursor-mobile-storage") === "1" ||
        window.localStorage.getItem("cursor-phone-storage") === "1";
      setStorageOk(granted);
      if (!granted) {
        setLoading(false);
        return;
      }
    }
    void load();
  }, [platform]);

  async function confirm(path = draft.trim() || directory?.absolute || "") {
    if (!path) {
      toast.error(t("gate.chooseDir"));
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/workspace", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ path }),
      });
      const body = (await response.json()) as { workspace?: string; error?: string };
      if (!response.ok || !body.workspace) throw new Error(body.error || t("gate.dirFail"));
      onReady(body.workspace);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("gate.dirFail"));
    } finally {
      setBusy(false);
    }
  }

  async function pickOnPc() {
    setPicking(true);
    try {
      const response = await fetch("/api/workspace/pick", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ start: draft.trim() || undefined }),
      });
      const body = (await response.json()) as { path?: string | null; cancelled?: boolean; error?: string };
      if (!response.ok) throw new Error(body.error || t("launcher.dialogFail"));
      if (body.cancelled || !body.path) return;
      setDraft(body.path);
      await load(body.path);
      await confirm(body.path);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("gate.pickFail"));
    } finally {
      setPicking(false);
    }
  }

  async function requestAndroidStorage() {
    try {
      // WebView / future Capacitor bridge can replace this with native permission.
      if ("permissions" in navigator) {
        try {
          await (navigator.permissions as Permissions).query({ name: "persistent-storage" as PermissionName });
        } catch {
          // Not all browsers expose storage permission names.
        }
      }
      window.localStorage.setItem("cursor-mobile-storage", "1");
      window.localStorage.setItem("cursor-phone-storage", "1");
      setStorageOk(true);
      toast.success(t("gate.storageOn"));
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("gate.storageFail"));
    }
  }

  if (platform === "android" && !storageOk) {
    return (
      <div className="mx-auto flex w-full max-w-lg min-h-0 flex-1 flex-col justify-center gap-4 overflow-y-auto bg-background px-6 py-8">
        <div className="flex size-12 items-center justify-center rounded-2xl bg-muted">
          <ShieldIcon className="size-6" />
        </div>
        <div className="flex flex-col gap-2">
          <h1 className="text-base font-semibold">{t("gate.storageTitle")}</h1>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t("gate.storageBody")}
          </p>
        </div>
        <Button type="button" className="h-11 w-full" onClick={() => void requestAndroidStorage()}>
          {t("gate.grant")}
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-lg min-h-0 flex-1 flex-col overflow-hidden bg-background">
      <div className="flex flex-col gap-2 border-b px-4 py-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <h1 className="text-base font-semibold">{t("gate.pickTitle")}</h1>
        <p className="text-xs text-muted-foreground">
          {t("gate.pickBody")}
        </p>
        {platform === "pc" ? (
          <Button
            type="button"
            className="h-11 w-full"
            disabled={picking || busy}
            onClick={() => void pickOnPc()}
          >
            <FolderOpenIcon />
            {picking ? t("gate.picking") : t("gate.pickPc")}
          </Button>
        ) : null}
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void load(draft.trim());
          }}
        >
          <Input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t("gate.path")}
            className="h-10 min-w-0 flex-1 font-mono text-sm"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
          <Button type="submit" variant="secondary" className="shrink-0" disabled={loading}>
            {t("gate.open")}
          </Button>
        </form>
      </div>

      <div className="flex items-center gap-2 border-b px-2 py-2">
        {directory && directory.parent !== null ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="shrink-0"
            onClick={() => void load(directory.parent ?? "")}
          >
            <ChevronLeftIcon />
            {t("files.back")}
          </Button>
        ) : null}
        <p className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
          {directory?.absolute || directory?.name || "…"}
        </p>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        {loading && !directory ? (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        ) : (
          <div className="flex flex-col gap-0.5 px-2 py-2">
            {directory?.items.map((item) => (
              <button
                key={item.absolute}
                type="button"
                onClick={() => void load(item.absolute)}
                className="flex items-center gap-2 rounded-xl px-2 py-2 text-left hover:bg-muted"
              >
                {item.absolute.match(/^[a-zA-Z]:\\?$/) || !directory.absolute ? (
                  <HardDriveIcon className="size-4 shrink-0 text-muted-foreground" />
                ) : (
                  <FolderIcon className="size-4 shrink-0 text-muted-foreground" />
                )}
                <span className="truncate font-mono text-sm">{item.name}</span>
              </button>
            ))}
            {directory && directory.items.length === 0 ? (
              <p className="px-3 py-8 text-center text-xs text-muted-foreground">
                {t("gate.noSubfolders")}
              </p>
            ) : null}
          </div>
        )}
      </ScrollArea>

      <div className="border-t px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Button
          type="button"
          className="h-11 w-full"
          disabled={busy || !(draft.trim() || directory?.absolute)}
          onClick={() => void confirm()}
        >
          {busy ? t("gate.opening") : t("gate.workHere")}
        </Button>
      </div>
    </div>
  );
}
