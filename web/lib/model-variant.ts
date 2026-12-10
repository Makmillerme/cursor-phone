import type { ChatModelInfo } from "@/lib/model-catalog-types";

const EFFORT_TOKENS = [
  "extra-high",
  "xhigh",
  "minimal",
  "none",
  "low",
  "medium",
  "high",
  "max",
] as const;

const CANON: Record<string, string> = {
  "extra-high": "xhigh",
  minimal: "none",
};

export const EFFORT_ORDER = ["none", "low", "medium", "high", "xhigh", "max"];

export type ModelVariant = {
  id: string;
  family: string;
  effort: string | null;
  fast: boolean;
  thinking: boolean;
};

export type GroupedCatalog = {
  model: string;
  effort: string;
  fast: string;
  models: ChatModelInfo[];
  efforts: Record<string, { value: string; name: string }[]>;
  fastModels: string[];
  variants: ModelVariant[];
};

export function parseModelId(id: string): ModelVariant {
  let rest = id;
  let fast = false;
  let thinking = false;
  let effort: string | null = null;
  if (rest.endsWith("-fast")) {
    fast = true;
    rest = rest.slice(0, -5);
  }
  for (const token of EFFORT_TOKENS) {
    const thinkingPrefix = `-thinking-${token}`;
    const thinkingSuffix = `-${token}-thinking`;
    const plain = `-${token}`;
    if (rest.endsWith(thinkingPrefix)) {
      thinking = true;
      effort = CANON[token] ?? token;
      rest = rest.slice(0, -thinkingPrefix.length);
      break;
    }
    if (rest.endsWith(thinkingSuffix)) {
      thinking = true;
      effort = CANON[token] ?? token;
      rest = rest.slice(0, -thinkingSuffix.length);
      break;
    }
    if (rest.endsWith(plain)) {
      effort = CANON[token] ?? token;
      rest = rest.slice(0, -plain.length);
      break;
    }
  }
  if (effort === null && rest.endsWith("-thinking")) {
    thinking = true;
    rest = rest.slice(0, -9);
  }
  return { id, family: rest || id, effort, fast, thinking };
}

export function cleanDisplayName(name: string) {
  let text = name.trim();
  const tails = [
    /(?:\s+fast)+$/i,
    /(?:\s+thinking)+$/i,
    /\s+extra\s+high$/i,
    /\s+extra-high$/i,
    /\s+xhigh$/i,
    /\s+minimal$/i,
    /\s+none$/i,
    /\s+low$/i,
    /\s+medium$/i,
    /\s+high$/i,
    /\s+max$/i,
  ];
  let changed = true;
  while (changed) {
    changed = false;
    const next = tails.reduce((value, pattern) => value.replace(pattern, ""), text).trim();
    if (next !== text) {
      text = next;
      changed = true;
    }
  }
  return text || name;
}

/** Collapse "Claude Sonnet 4.5" / "claude-sonnet-4-5" style labels for dedupe. */
export function modelNameKey(name: string) {
  return cleanDisplayName(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function preferFamilyId(current: string, challenger: string, preferredId = "") {
  const preferredFamily = preferredId ? parseModelId(preferredId).family : "";
  if (preferredFamily && challenger === preferredFamily) return challenger;
  if (preferredFamily && current === preferredFamily) return current;
  const score = (id: string) => {
    let n = 0;
    if (id.startsWith("cursor-")) n -= 2;
    if (id.includes(".")) n += 1; // prefer dotted ids over dashed (claude-4.5-sonnet vs claude-sonnet-4-5)
    n -= id.length / 1000;
    return n;
  };
  return score(challenger) > score(current) ? challenger : current;
}

export function preferredEffort(values: string[]) {
  for (const effort of ["high", "medium", "xhigh", "low", "max", "none"]) {
    if (values.includes(effort)) return effort;
  }
  return values[0] ?? "";
}

export function isFamilyHidden(
  family: string,
  hidden: string[],
  variants: { id: string; family: string }[],
) {
  const ids = variants.filter((item) => item.family === family).map((item) => item.id);
  if (ids.length === 0) return hidden.includes(family);
  const listed = ids.filter((id) => hidden.includes(id));
  const unlisted = ids.filter((id) => !hidden.includes(id));
  if (listed.length > 0) return unlisted.length === 0;
  return hidden.includes(family);
}

export function resolveVariantId(
  variants: ModelVariant[],
  family: string,
  effort: string,
  fast: boolean,
) {
  const mine = variants.filter((item) => item.family === family);
  if (mine.length === 0) return family;
  const wanted = effort || null;
  let pool = wanted ? mine.filter((item) => item.effort === wanted) : mine.filter((item) => !item.effort);
  if (pool.length === 0) pool = mine;
  if (wanted && wanted !== "none" && pool.some((item) => item.thinking)) {
    pool = pool.filter((item) => item.thinking);
  }
  if ((wanted === "none" || !wanted) && pool.some((item) => !item.thinking)) {
    pool = pool.filter((item) => !item.thinking);
  }
  if (fast && pool.some((item) => item.fast)) pool = pool.filter((item) => item.fast);
  else if (pool.some((item) => !item.fast)) pool = pool.filter((item) => !item.fast);
  return pool[0]?.id ?? mine[0].id;
}

export function groupModelCatalog(rows: ChatModelInfo[], preferredId = ""): GroupedCatalog {
  const families = new Map<
    string,
    { name: string; context: number | null; variants: ModelVariant[] }
  >();
  for (const row of rows) {
    const parsed = parseModelId(row.id);
    const current = families.get(parsed.family);
    if (!current) {
      families.set(parsed.family, {
        name: cleanDisplayName(row.name),
        context: row.context,
        variants: [parsed],
      });
      continue;
    }
    current.variants.push(parsed);
    const cleaned = cleanDisplayName(row.name);
    if (cleaned.length < current.name.length) current.name = cleaned;
    if (row.context && (current.context === null || row.context > current.context)) {
      current.context = row.context;
    }
  }

  const models: ChatModelInfo[] = [];
  const efforts: GroupedCatalog["efforts"] = {};
  const fastModels: string[] = [];
  const variants: ModelVariant[] = [];

  // Collapse duplicate display names (claude-4.5-sonnet vs claude-sonnet-4-5, cursor-grok-*).
  const byName = new Map<
    string,
    { id: string; name: string; context: number | null; variants: ModelVariant[] }
  >();
  for (const [id, family] of families) {
    if (id === "auto" && families.has("default")) continue;
    const nameKey = modelNameKey(family.name) || id;
    const existing = byName.get(nameKey);
    if (!existing) {
      byName.set(nameKey, { id, name: family.name, context: family.context, variants: [...family.variants] });
      continue;
    }
    const keepId = preferFamilyId(existing.id, id, preferredId);
    if (keepId === id) {
      existing.id = id;
      if (family.name.length < existing.name.length) existing.name = family.name;
    }
    existing.variants.push(...family.variants);
    if (family.context && (existing.context === null || family.context > existing.context)) {
      existing.context = family.context;
    }
  }

  for (const family of byName.values()) {
    const id = family.id;
    // Remap merged aliases so resolveVariantId matches the kept family id.
    const remapped = family.variants.map((item) =>
      item.family === id ? item : { ...item, family: id },
    );
    models.push({ id, name: family.name, context: family.context });
    variants.push(...remapped);
    const values = [
      ...new Set(remapped.map((item) => item.effort).filter((item): item is string => Boolean(item))),
    ].sort((left, right) => {
      const a = EFFORT_ORDER.indexOf(left);
      const b = EFFORT_ORDER.indexOf(right);
      return (a === -1 ? 99 : a) - (b === -1 ? 99 : b);
    });
    efforts[id] = values.map((value) => ({ value, name: value }));
    if (remapped.some((item) => item.fast)) fastModels.push(id);
  }

  const preferredFamily = preferredId ? parseModelId(preferredId).family : "";
  const model =
    (preferredFamily && models.some((item) => item.id === preferredFamily) ? preferredFamily : "") ||
    models.find((item) => item.id === "default" || item.id === "auto")?.id ||
    models[0]?.id ||
    "";
  const effortValues = efforts[model]?.map((item) => item.value) ?? [];
  return {
    model,
    effort: preferredEffort(effortValues),
    fast: "false",
    models,
    efforts,
    fastModels,
    variants,
  };
}
