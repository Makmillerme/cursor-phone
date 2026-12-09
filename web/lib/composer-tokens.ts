export type ComposerToken =
  | { kind: "text"; value: string }
  | { kind: "file"; path: string }
  | { kind: "command"; name: string };

const TOKEN_RE = /(@[^\s]+|\/[A-Za-z0-9_.:-]{1,64})/g;

export function basenameOf(path: string) {
  const cleaned = path.replace(/^@/, "").replace(/\\/g, "/");
  const parts = cleaned.split("/").filter(Boolean);
  return parts[parts.length - 1] || cleaned;
}

export function tokenizeComposer(text: string, commandNames?: Iterable<string>): ComposerToken[] {
  const names = new Set(
    [...(commandNames ?? [])].map((name) => name.trim().toLowerCase()).filter(Boolean),
  );
  const tokens: ComposerToken[] = [];
  let last = 0;
  const pattern = new RegExp(TOKEN_RE.source, "g");
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > last) {
      tokens.push({ kind: "text", value: text.slice(last, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith("@") && raw.length > 1) {
      tokens.push({ kind: "file", path: raw.slice(1) });
    } else if (raw.startsWith("/")) {
      const name = raw.slice(1);
      if (names.size === 0 || names.has(name.toLowerCase())) {
        tokens.push({ kind: "command", name });
      } else {
        tokens.push({ kind: "text", value: raw });
      }
    } else {
      tokens.push({ kind: "text", value: raw });
    }
    last = match.index + raw.length;
  }
  if (last < text.length) tokens.push({ kind: "text", value: text.slice(last) });
  if (tokens.length === 0) tokens.push({ kind: "text", value: "" });
  return tokens;
}

export function serializeComposer(tokens: ComposerToken[]) {
  return tokens
    .map((token) => {
      if (token.kind === "file") return `@${token.path}`;
      if (token.kind === "command") return `/${token.name}`;
      return token.value;
    })
    .join("");
}

/** Find slash command tokens that belong to the catalog (with optional path for skills). */
export function findCatalogCommands<
  T extends { name: string; path?: string | null | undefined },
>(text: string, catalog: T[]): T[] {
  const byName = new Map(catalog.map((item) => [item.name.toLowerCase(), item]));
  const found: T[] = [];
  const seen = new Set<string>();
  const pattern = /(?:^|[\s\n])\/([A-Za-z0-9_.:-]{1,64})(?=$|[\s\n])/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    const name = match[1] ?? "";
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    const row = byName.get(key);
    if (!row) continue;
    seen.add(key);
    found.push(row);
  }
  return found;
}
