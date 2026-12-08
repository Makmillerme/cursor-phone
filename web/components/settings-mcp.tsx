"use client";

import { FileJsonIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

type McpServerRow = {
  id: string;
  scope: "user" | "project";
  enabled: boolean;
  transport: "stdio" | "http" | "sse";
  detail: string;
  envKeys: number;
  builtin: boolean;
};

type Payload = { servers: McpServerRow[]; projectFile?: string | null; error?: string; text?: string };

export function SettingsMcp({ active }: { active: boolean }) {
  const { t } = useI18n();
  const [servers, setServers] = useState<McpServerRow[]>([]);
  const [projectFile, setProjectFile] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [jsonOpen, setJsonOpen] = useState(false);
  const [jsonScope, setJsonScope] = useState<"user" | "project">("user");
  const [jsonText, setJsonText] = useState("");
  const [name, setName] = useState("");
  const [scope, setScope] = useState<"user" | "project">("user");
  const [transport, setTransport] = useState<"stdio" | "http">("stdio");
  const [command, setCommand] = useState("");
  const [args, setArgs] = useState("");
  const [url, setUrl] = useState("");

  function apply(body: Payload) {
    const rows = Array.isArray(body.servers) ? body.servers : [];
    setServers(rows.filter((server) => !server.builtin));
    setProjectFile(body.projectFile ?? null);
  }

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let first = true;
    async function tick() {
      try {
        const response = await fetch("/api/mcp", { cache: "no-store" });
        const body = (await response.json()) as Payload;
        if (!response.ok) throw new Error(body.error || t("settings.mcpFail"));
        if (!cancelled) apply(body);
      } catch (error: unknown) {
        if (!cancelled && first) {
          toast.error(error instanceof Error ? error.message : t("settings.mcpFail"));
        }
      } finally {
        first = false;
        if (!cancelled) setLoading(false);
      }
    }
    setLoading(true);
    void tick();
    const timer = window.setInterval(() => {
      void tick();
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [active]);

  async function mutate(body: Record<string, unknown>) {
    const response = await fetch("/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const next = (await response.json()) as Payload;
    if (!response.ok) {
      toast.error(next.error || t("settings.mcpFail"));
      return false;
    }
    apply(next);
    return true;
  }

  async function add() {
    const id = name.trim();
    if (!id) {
      toast.error(t("settings.mcpNeedName"));
      return;
    }
    if (scope === "project" && !projectFile) {
      toast.error(t("settings.mcpNeedTarget"));
      return;
    }
    const ok = await mutate({
      action: "add",
      scope,
      id,
      transport,
      command,
      args: args.trim() ? args.trim().split(/\s+/) : [],
      url,
    });
    if (!ok) return;
    setName("");
    setCommand("");
    setArgs("");
    setUrl("");
    setAdding(false);
    toast.success(t("settings.mcpAdded"));
  }

  async function openJson(nextScope: "user" | "project") {
    if (nextScope === "project" && !projectFile) {
      toast.error(t("settings.mcpNeedTarget"));
      return;
    }
    const response = await fetch(`/api/mcp?raw=1&scope=${nextScope}`, { cache: "no-store" });
    const body = (await response.json()) as Payload;
    if (!response.ok || typeof body.text !== "string") {
      toast.error(body.error || t("settings.mcpFail"));
      return;
    }
    setJsonScope(nextScope);
    setJsonText(body.text);
    setAdding(false);
    setJsonOpen(true);
  }

  async function saveJson() {
    const ok = await mutate({ action: "write-json", scope: jsonScope, text: jsonText });
    if (!ok) return;
    setJsonOpen(false);
    toast.success(t("settings.mcpJsonSaved"));
  }

  return (
    <div className="flex w-full max-w-full min-w-0 flex-col gap-2 overflow-x-hidden">
      <p className="text-[0.7rem] leading-4 text-muted-foreground">{t("settings.mcpHint")}</p>
      <div className="flex w-full min-w-0 flex-wrap gap-1">
        <Button
          type="button"
          size="sm"
          variant={jsonOpen ? "secondary" : "ghost"}
          className="h-7 shrink-0"
          aria-label={t("settings.mcpJson")}
          onClick={() => void openJson(projectFile ? jsonScope : "user")}
        >
          <FileJsonIcon className="size-3.5" />
          {t("settings.mcpJson")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={adding ? "secondary" : "ghost"}
          className="h-7 shrink-0"
          aria-label={t("settings.mcpAdd")}
          onClick={() => {
            setJsonOpen(false);
            setAdding(true);
          }}
        >
          <PlusIcon className="size-3.5" />
          {t("settings.mcpAdd")}
        </Button>
      </div>
      {!projectFile ? (
        <p className="text-[0.7rem] leading-4 text-muted-foreground">{t("settings.mcpSshHint")}</p>
      ) : null}

      <Dialog
        open={adding}
        onOpenChange={(open) => {
          setAdding(open);
          if (open) setJsonOpen(false);
        }}
      >
        <DialogContent className="flex max-h-[min(85dvh,36rem)] flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>{t("settings.mcpAdd")}</DialogTitle>
            <DialogDescription>{t("settings.mcpAddHint")}</DialogDescription>
          </DialogHeader>
          <Input value={name} placeholder={t("settings.mcpName")} onChange={(event) => setName(event.target.value)} />
          <div className="flex flex-wrap gap-1">
            {(["user", "project"] as const).map((id) => (
              <Button
                key={id}
                type="button"
                size="sm"
                variant={scope === id ? "secondary" : "ghost"}
                disabled={id === "project" && !projectFile}
                onClick={() => setScope(id)}
              >
                {id === "project" ? t("settings.mcpProject") : t("settings.mcpUser")}
              </Button>
            ))}
            {(["stdio", "http"] as const).map((id) => (
              <Button
                key={id}
                type="button"
                size="sm"
                variant={transport === id ? "secondary" : "ghost"}
                onClick={() => setTransport(id)}
              >
                {id === "stdio" ? t("settings.mcpStdio") : t("settings.mcpHttp")}
              </Button>
            ))}
          </div>
          {transport === "http" ? (
            <Input value={url} placeholder={t("settings.mcpUrl")} onChange={(event) => setUrl(event.target.value)} />
          ) : (
            <>
              <Input
                value={command}
                placeholder={t("settings.mcpCommand")}
                onChange={(event) => setCommand(event.target.value)}
              />
              <Input value={args} placeholder={t("settings.mcpArgs")} onChange={(event) => setArgs(event.target.value)} />
            </>
          )}
          <DialogFooter>
            <Button type="button" className="min-w-0 flex-1" onClick={() => void add()}>
              {t("settings.mcpSave")}
            </Button>
            <DialogClose asChild>
              <Button type="button" variant="ghost" className="min-w-0 flex-1">
                {t("settings.mcpCancel")}
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={jsonOpen} onOpenChange={setJsonOpen}>
        <DialogContent className="flex max-h-[min(85dvh,36rem)] flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>{t("settings.mcpJson")}</DialogTitle>
            <DialogDescription>{t("settings.mcpJsonHint")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-1">
            {(["user", "project"] as const).map((id) => (
              <Button
                key={id}
                type="button"
                size="sm"
                variant={jsonScope === id ? "secondary" : "ghost"}
                disabled={id === "project" && !projectFile}
                onClick={() => void openJson(id)}
              >
                {id === "project" ? t("settings.mcpProject") : t("settings.mcpUser")}
              </Button>
            ))}
          </div>
          <Textarea
            value={jsonText}
            onChange={(event) => setJsonText(event.target.value)}
            className="min-h-32 min-w-0 flex-1 overflow-x-auto font-mono text-xs"
            spellCheck={false}
          />
          <DialogFooter>
            <Button type="button" className="min-w-0 flex-1" onClick={() => void saveJson()}>
              {t("settings.mcpSave")}
            </Button>
            <DialogClose asChild>
              <Button type="button" variant="ghost" className="min-w-0 flex-1">
                {t("settings.mcpCancel")}
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {loading && servers.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("ui.loading")}</p>
      ) : null}
      {servers.length === 0 && !loading ? (
        <p className="text-sm text-muted-foreground">{t("settings.mcpEmpty")}</p>
      ) : null}
      {servers.map((server) => (
        <div key={`${server.scope}:${server.id}`} className="flex w-full min-w-0 flex-col gap-1 overflow-hidden rounded-xl border px-2.5 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <p className="min-w-0 flex-1 truncate text-sm font-medium">
              {server.builtin ? t("settings.mcpPhoneName") : server.id}
            </p>
            <Switch
              className="shrink-0"
              checked={server.enabled}
              disabled={server.builtin}
              onCheckedChange={(checked) => {
                if (server.builtin) return;
                void mutate({ action: "toggle", scope: server.scope, id: server.id, enabled: checked });
              }}
            />
            {server.builtin ? null : (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 shrink-0 px-2 text-xs"
                  onClick={() => {
                    void fetch("/api/agent-tools", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "mcp-login", name: server.id }),
                    })
                      .then(async (response) => {
                        const body = (await response.json()) as { ok?: boolean; error?: string };
                        if (!response.ok || !body.ok) throw new Error(body.error || t("settings.mcpFail"));
                        toast.success(t("settings.mcpLogin"));
                      })
                      .catch((error) =>
                        toast.error(error instanceof Error ? error.message : t("settings.mcpFail")),
                      );
                  }}
                >
                  {t("settings.mcpLogin")}
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-8 shrink-0"
                  aria-label={t("settings.mcpDelete")}
                  onClick={() => {
                    void mutate({ action: "remove", scope: server.scope, id: server.id }).then((ok) => {
                      if (ok) toast.success(t("settings.mcpRemoved"));
                    });
                  }}
                >
                  <Trash2Icon className="size-4" />
                </Button>
              </>
            )}
          </div>
          <p className="truncate text-[0.65rem] text-muted-foreground">
            {server.builtin
              ? t("settings.mcpPhoneDetail")
              : `${server.scope === "project" ? `${t("settings.mcpProject")} · ` : ""}${server.detail}`}
          </p>
        </div>
      ))}
      <p className="text-[0.7rem] leading-4 text-muted-foreground">{t("settings.mcpNewThread")}</p>
    </div>
  );
}
