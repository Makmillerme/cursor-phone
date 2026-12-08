"use client";

import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import { EditorView } from "@codemirror/view";
import { vscodeDark } from "@uiw/codemirror-theme-vscode";
import CodeMirror from "@uiw/react-codemirror";
import { FileCodeIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { isImagePath } from "@/lib/file-kinds";

function languageFor(path: string) {
  const name = path.split("/").pop()?.toLowerCase() ?? "";
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";
  if (ext === ".json") return json();
  if (ext === ".css" || ext === ".scss") return css();
  if (ext === ".html" || ext === ".htm") return html();
  if (ext === ".md" || ext === ".mdx") return markdown();
  if (ext === ".py") return python();
  if ([".ts", ".tsx", ".mts", ".cts"].includes(ext)) {
    return javascript({ jsx: true, typescript: true });
  }
  if ([".js", ".jsx", ".mjs", ".cjs"].includes(ext)) {
    return javascript({ jsx: true });
  }
  return null;
}

const wrap = EditorView.lineWrapping;

export function EditorScreen({
  path,
  onInsert,
}: {
  path: string | null;
  onInsert: (filePath: string) => void;
}) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [value, setValue] = useState("");
  const [saved, setSaved] = useState("");
  const [binary, setBinary] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    const onRestore = (event: Event) => {
      const paths = (event as CustomEvent<{ paths?: string[] }>).detail?.paths ?? [];
      if (!path || paths.length === 0) return;
      if (!paths.includes(path)) return;
      setReloadNonce((value) => value + 1);
    };
    window.addEventListener("cursor-mobile-files-restored", onRestore as EventListener);
    return () => window.removeEventListener("cursor-mobile-files-restored", onRestore as EventListener);
  }, [path]);

  useEffect(() => {
    if (!path) {
      setValue("");
      setSaved("");
      setBinary(false);
      setTruncated(false);
      setError(null);
      setLoading(false);
      return;
    }
    if (isImagePath(path)) {
      setValue("");
      setSaved("");
      setBinary(true);
      setTruncated(false);
      setError(t("editor.imageHint"));
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetch(`/api/files?edit=1&path=${encodeURIComponent(path)}`)
      .then(async (response) => {
        const body = (await response.json()) as {
          text?: string;
          binary?: boolean;
          truncated?: boolean;
          error?: string;
        };
        if (!response.ok) throw new Error(body.error || t("editor.openFail"));
        if (cancelled) return;
        setBinary(Boolean(body.binary));
        setTruncated(Boolean(body.truncated));
        setValue(body.text ?? "");
        setSaved(body.text ?? "");
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : t("editor.openFail");
        setError(message);
        toast.error(message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [path, t, reloadNonce]);

  const extensions = useMemo(() => {
    const lang = path ? languageFor(path) : null;
    return lang ? [wrap, lang] : [wrap];
  }, [path]);

  const dirty = value !== saved;
  const name = path?.split("/").pop() || "";

  const save = useCallback(async () => {
    if (!path || binary || truncated) return;
    setSaving(true);
    try {
      const response = await fetch("/api/files", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ op: "write", path, content: value }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error || t("editor.saveFail"));
      setSaved(value);
      toast.success(t("editor.saved"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("editor.saveFail"));
    } finally {
      setSaving(false);
    }
  }, [binary, path, t, truncated, value]);

  if (!path) {
    return (
      <div className="flex h-full min-h-0 flex-col items-center justify-center gap-2 px-6 text-center">
        <FileCodeIcon className="size-8 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">{t("editor.empty")}</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const blocked = binary || truncated || Boolean(error);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b px-2 py-2">
        <p className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
          {name}
          {dirty ? " •" : ""}
        </p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="h-8 rounded-xl"
          onClick={() => onInsert(path)}
        >
          {t("files.insert")}
        </Button>
        <Button
          type="button"
          size="sm"
          className="h-8 rounded-xl"
          disabled={!dirty || blocked || saving}
          onClick={() => void save()}
        >
          {t("editor.save")}
        </Button>
      </div>
      {blocked ? (
        <div className="flex min-h-0 flex-1 items-center justify-center px-6 text-center text-sm text-muted-foreground">
          {error || (binary ? t("editor.binary") : t("editor.tooBig"))}
        </div>
      ) : (
        <div data-editor className="min-h-0 flex-1">
          <CodeMirror
            value={value}
            height="100%"
            className="h-full"
            theme={vscodeDark}
            extensions={extensions}
            basicSetup={{
              foldGutter: false,
              dropCursor: false,
              autocompletion: false,
            }}
            onChange={setValue}
          />
        </div>
      )}
    </div>
  );
}
