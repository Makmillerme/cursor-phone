const VERB = /^(?:відкрий|покажи|open|show|visit|зайди(?:\s+на)?)\s+(\S+)/i;

export function resolveAddress(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      if (url.protocol !== "http:" && url.protocol !== "https:") return null;
      return url.toString();
    } catch {
      return null;
    }
  }
  if (!/\s/.test(trimmed) && /^(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(trimmed)) {
    return new URL(`http://${trimmed}`).toString();
  }
  if (!/\s/.test(trimmed) && /^[\w.-]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(trimmed)) {
    return new URL(`https://${trimmed}`).toString();
  }
  return `https://html.duckduckgo.com/html/?q=${encodeURIComponent(trimmed)}`;
}

export function explicitPage(text: string) {
  const trimmed = text.trim();
  const whole = resolveAddress(trimmed);
  if (whole && !whole.includes("duckduckgo.com/")) return whole;
  const verb = trimmed.match(VERB);
  if (!verb) return null;
  const target = resolveAddress(verb[1].replace(/[.,;]+$/g, ""));
  if (target && !target.includes("duckduckgo.com/")) return target;
  return null;
}

const LOCAL =
  /https?:\/\/(?:\[::1\]|localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d{2,5})?(?:\/[^\s<>"'`)\]}]*)?/gi;

const MCP_DASHBOARD_PORTS = new Set(["24282", "6274", "6277"]);

export function isMcpWebUi(url: string) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1" && host !== "0.0.0.0") {
      return false;
    }
    const path = `${parsed.pathname}${parsed.search}`.toLowerCase();
    if (MCP_DASHBOARD_PORTS.has(parsed.port)) return true;
    if (path.includes("dashboard") || path.includes("inspector") || path.includes("serena")) return true;
    return false;
  } catch {
    return false;
  }
}

export function isSameOriginUrl(url: string, origin?: string) {
  const base = origin ?? (typeof window !== "undefined" ? window.location.origin : "");
  if (!base) return false;
  try {
    return new URL(url).origin === new URL(base).origin;
  } catch {
    return false;
  }
}

export function textOf(value: unknown, limit = 12000) {
  const parts: string[] = [];
  let left = limit;
  const walk = (item: unknown) => {
    if (left <= 0) return;
    if (typeof item === "string") {
      const slice = item.slice(0, left);
      left -= slice.length;
      parts.push(slice);
      return;
    }
    if (!item || typeof item !== "object") return;
    if (Array.isArray(item)) {
      for (const child of item) walk(child);
      return;
    }
    for (const child of Object.values(item)) walk(child);
  };
  walk(value);
  return parts.join("\n");
}

export function localServerUrls(text: string) {
  const found: string[] = [];
  for (const match of text.matchAll(LOCAL)) {
    const raw = match[0].replace(/[.,;:]+$/g, "");
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    if (url.hostname === "0.0.0.0" || url.hostname === "::1" || url.hostname === "localhost") {
      url.hostname = "127.0.0.1";
    }
    const next = url.toString();
    if (!found.includes(next)) found.push(next);
    if (found.length >= 4) break;
  }
  return found;
}
