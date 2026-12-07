export type SearchHit = { title: string; url: string; snippet: string };

const AGENT =
  "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

function strip(value: string) {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function realUrl(href: string) {
  const decoded = href.replace(/&amp;/g, "&");
  const absolute = decoded.startsWith("//") ? `https:${decoded}` : decoded;
  try {
    const url = new URL(absolute, "https://duckduckgo.com");
    const target = url.searchParams.get("uddg");
    if (target && /^https?:\/\//i.test(target)) return target;
  } catch {
    return null;
  }
  return null;
}

function hitsFrom(html: string) {
  const hits: SearchHit[] = [];
  const seen = new Set<string>();
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = match[1].match(/\bhref\s*=\s*("([^"]*)"|'([^']*)')/i);
    const raw = href?.[2] || href?.[3] || "";
    const url = realUrl(raw);
    const title = strip(match[2]);
    if (!url || !title || seen.has(url) || title.length < 2) continue;
    seen.add(url);
    hits.push({ title: title.slice(0, 140), url, snippet: "" });
    if (hits.length >= 10) break;
  }
  return hits;
}

async function fetchHtml(url: string) {
  const response = await fetch(url, {
    headers: { "user-agent": AGENT, accept: "text/html" },
    redirect: "follow",
    signal: AbortSignal.timeout(15_000),
  });
  return response.text();
}

export async function searchWeb(query: string) {
  const q = query.trim().slice(0, 180);
  if (!q) return [];
  const encoded = encodeURIComponent(q);
  for (const url of [
    `https://lite.duckduckgo.com/lite/?q=${encoded}`,
    `https://html.duckduckgo.com/html/?q=${encoded}`,
  ]) {
    try {
      const html = await fetchHtml(url);
      if (/captcha|anomaly-modal|unfortunately/i.test(html) && !html.includes("result__a") && !html.includes("uddg=")) {
        continue;
      }
      const hits = hitsFrom(html);
      if (hits.length > 0) return hits;
    } catch {
      continue;
    }
  }
  return [];
}
