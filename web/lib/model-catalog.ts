import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type { ChatModelInfo } from "@/lib/model-catalog-types";
import { groupModelCatalog, type GroupedCatalog } from "@/lib/model-variant";

export type { ChatModelInfo };

const CACHE_CANDIDATES = [
  path.join(os.homedir(), ".grok", "agent-host", "models_cache.json"),
  path.join(os.homedir(), ".cursor", "models_cache.json"),
];
const CATALOG_MEM_MS = 60_000;

type Variant = {
  legacySlug?: string;
  parameterValues?: { id?: string; value?: string }[];
};

type ParamDef = {
  id?: string;
  parameterType?: { enumParameter?: { values?: { value?: string }[] } };
};

type RawModel = {
  serverModelName?: string;
  clientDisplayName?: string;
  name?: string;
  defaultOn?: boolean;
  variants?: Variant[];
  parameterDefinitions?: ParamDef[];
};

export type Catalog = GroupedCatalog;

let catalogHold: { at: number; value: Catalog } | null = null;
let catalogInflight: Promise<Catalog> | null = null;

function tokens(value: string) {
  const match = /^(\d+)([km])?$/i.exec(value.trim());
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return null;
  if (match[2]?.toLowerCase() === "m") return amount * 1_000_000;
  if (match[2]?.toLowerCase() === "k") return amount * 1_000;
  return amount;
}

function paramsOf(variant: Variant) {
  const params: Record<string, string> = {};
  for (const item of variant.parameterValues ?? []) {
    if (typeof item.id === "string" && typeof item.value === "string") params[item.id] = item.value;
  }
  return params;
}

async function listFromCli(): Promise<Catalog> {
  const { runAgent } = await import("@/lib/agent-cli");
  const result = await runAgent(["--list-models"], { timeoutMs: 40_000 });
  const text = `${result.stdout}`.replace(/\x1b\[[0-9;]*m/g, "");
  const models: ChatModelInfo[] = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    // Legacy: "id - Display Name"
    let match = /^\s*([A-Za-z0-9][A-Za-z0-9._:-]*)\s+-\s+(.+?)\s*(\(.*\))?\s*$/.exec(line);
    if (match) {
      const id = match[1];
      if (!seen.has(id)) {
        seen.add(id);
        models.push({ id, name: match[2].trim(), context: null });
      }
      continue;
    }
    // Current agent: "  - grok-4.7" or "  * default (default)"
    match = /^\s*[*-]\s+([A-Za-z0-9][A-Za-z0-9._:-]*)\b/.exec(line);
    if (!match) continue;
    const id = match[1];
    if (seen.has(id)) continue;
    seen.add(id);
    models.push({ id, name: id === "default" ? "Auto" : id, context: null });
  }
  if (models.length === 0) {
    throw new Error(result.stderr.trim() || "Cursor не повернув список моделей (потрібен вхід)");
  }
  return groupModelCatalog(
    models,
    models.find((item) => item.id === "auto" || item.id === "default")?.id ?? models[0].id,
  );
}

async function readCacheFile(): Promise<string | null> {
  for (const file of CACHE_CANDIDATES) {
    try {
      return await readFile(/*turbopackIgnore: true*/ file, "utf8");
    } catch {
      /* try next */
    }
  }
  return null;
}

async function readCatalogUncached(): Promise<Catalog> {
  const raw = await readCacheFile();
  if (!raw) return listFromCli();
  const parsed = JSON.parse(raw) as { models?: Record<string, RawModel> };
  const rows = Object.values(parsed.models ?? {});
  if (rows.length === 0) return listFromCli();
  const models: ChatModelInfo[] = [];
  let fallback = "";
  let preferredModel = "";

  for (const row of rows) {
    const id = row.serverModelName?.trim() || row.name?.trim() || "";
    const name = row.clientDisplayName?.trim() || row.name?.trim() || id;
    if (!id || !name) continue;
    const variantRows = row.variants ?? [];
    const variants = variantRows.map(paramsOf);
    const contextValue = variants.find((item) => item.context)?.context ?? "";
    const baseContext = tokens(contextValue);
    models.push({ id, name, context: baseContext });
    // Expand variant slugs (grok-4.7-high, …) so groupModelCatalog can build efforts/fast.
    const seen = new Set<string>([id]);
    for (const variant of variantRows) {
      const params = paramsOf(variant);
      const effort = params.reasoning_effort || params.effort || "";
      const fast = params.fast === "true";
      const slug =
        variant.legacySlug?.trim() ||
        (effort ? `${id}-${effort}${fast ? "-fast" : ""}` : "");
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      models.push({
        id: slug,
        name,
        context: tokens(params.context || contextValue) ?? baseContext,
      });
    }
    // Some models only declare enum effort in parameterDefinitions.
    if (variantRows.length === 0) {
      const effortDef = (row.parameterDefinitions ?? []).find(
        (item) => item.id === "reasoning_effort" || item.id === "effort",
      );
      for (const entry of effortDef?.parameterType?.enumParameter?.values ?? []) {
        const value = entry.value?.trim();
        if (!value) continue;
        const slug = `${id}-${value}`;
        if (seen.has(slug)) continue;
        seen.add(slug);
        models.push({ id: slug, name, context: baseContext });
      }
    }
    if (!fallback) fallback = id;
    if (row.defaultOn && id !== "default" && !preferredModel) preferredModel = id;
  }

  if (models.length === 0) return listFromCli();
  return groupModelCatalog(models, preferredModel || fallback);
}

export async function readCatalog(): Promise<Catalog> {
  if (catalogHold && Date.now() - catalogHold.at < CATALOG_MEM_MS) return catalogHold.value;
  if (catalogInflight) return catalogInflight;
  catalogInflight = readCatalogUncached()
    .then((value) => {
      catalogHold = { at: Date.now(), value };
      return value;
    })
    .finally(() => {
      catalogInflight = null;
    });
  return catalogInflight;
}
