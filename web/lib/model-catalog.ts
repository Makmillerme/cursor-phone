import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type { ChatModelInfo } from "@/lib/model-catalog-types";
import { groupModelCatalog, type GroupedCatalog } from "@/lib/model-variant";

export type { ChatModelInfo };

const CACHE = path.join(os.homedir(), ".cursor", "models_cache.json");
const CATALOG_MEM_MS = 60_000;

type Variant = {
  parameterValues?: { id?: string; value?: string }[];
};

type RawModel = {
  serverModelName?: string;
  clientDisplayName?: string;
  defaultOn?: boolean;
  variants?: Variant[];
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
    const match = /^\s*([A-Za-z0-9][A-Za-z0-9._:-]*)\s+-\s+(.+?)\s*(\(.*\))?\s*$/.exec(line);
    if (!match) continue;
    const id = match[1];
    if (seen.has(id)) continue;
    seen.add(id);
    models.push({ id, name: match[2].trim(), context: null });
  }
  if (models.length === 0) {
    throw new Error(result.stderr.trim() || "Cursor не повернув список моделей (потрібен вхід)");
  }
  return groupModelCatalog(models, models.find((item) => item.id === "auto")?.id ?? models[0].id);
}

async function readCatalogUncached(): Promise<Catalog> {
  let raw: string;
  try {
    raw = await readFile(CACHE, "utf8");
  } catch {
    return listFromCli();
  }
  const parsed = JSON.parse(raw) as { models?: Record<string, RawModel> };
  const rows = Object.values(parsed.models ?? {});
  if (rows.length === 0) return listFromCli();
  const models: ChatModelInfo[] = [];
  let fallback = "";
  let preferredModel = "";

  for (const row of rows) {
    const id = row.serverModelName?.trim() ?? "";
    const name = row.clientDisplayName?.trim() || id;
    if (!id || !name) continue;
    const variants = (row.variants ?? []).map(paramsOf);
    const contextValue = variants.find((item) => item.context)?.context ?? "";
    models.push({ id, name, context: tokens(contextValue) });
    if (!fallback) fallback = id;
    if (row.defaultOn && id !== "default" && !preferredModel) preferredModel = id;
  }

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
