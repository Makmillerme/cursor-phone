import { readFile } from "node:fs/promises";

import type { ChatModelInfo } from "@/lib/model-catalog-types";

export type { ChatModelInfo };

const CACHE = "/root/.grok/agent-host/models_cache.json";

const EFFORT_ORDER = ["low", "medium", "high", "xhigh", "max"];

type Variant = {
  parameterValues?: { id?: string; value?: string }[];
};

type RawModel = {
  serverModelName?: string;
  clientDisplayName?: string;
  defaultOn?: boolean;
  variants?: Variant[];
};

export type Catalog = {
  model: string;
  effort: string;
  fast: string;
  models: ChatModelInfo[];
  efforts: Record<string, { value: string; name: string }[]>;
  fastModels: string[];
};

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

function preferred(values: string[]) {
  for (const effort of ["high", "medium", "xhigh", "low", "max"]) {
    if (values.includes(effort)) return effort;
  }
  return values[0] ?? "";
}

export async function readCatalog(): Promise<Catalog> {
  const parsed = JSON.parse(await readFile(CACHE, "utf8")) as { models?: Record<string, RawModel> };
  const rows = Object.values(parsed.models ?? {});
  const models: ChatModelInfo[] = [];
  const efforts: Catalog["efforts"] = {};
  const fastModels: string[] = [];
  let fallback = "";
  let preferredModel = "";

  for (const row of rows) {
    const id = row.serverModelName?.trim() ?? "";
    const name = row.clientDisplayName?.trim() || id;
    if (!id || !name) continue;
    const variants = (row.variants ?? []).map(paramsOf);
    const effortValues = [
      ...new Set(variants.map((item) => item.reasoning_effort).filter((item): item is string => Boolean(item))),
    ].sort((a, b) => {
      const left = EFFORT_ORDER.indexOf(a);
      const right = EFFORT_ORDER.indexOf(b);
      return (left === -1 ? 99 : left) - (right === -1 ? 99 : right);
    });
    efforts[id] = effortValues.map((value) => ({ value, name: value }));
    if (variants.some((item) => item.fast === "true")) fastModels.push(id);
    const contextValue = variants.find((item) => item.context)?.context ?? "";
    models.push({ id, name, context: tokens(contextValue) });
    if (!fallback) fallback = id;
    if (row.defaultOn && id !== "default" && !preferredModel) preferredModel = id;
    if (id === "grok-4.7") preferredModel = id;
  }

  const model = preferredModel || fallback;
  return {
    model,
    effort: preferred(efforts[model]?.map((item) => item.value) ?? []),
    fast: "false",
    models,
    efforts,
    fastModels,
  };
}
