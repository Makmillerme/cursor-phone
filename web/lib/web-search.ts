export type SearchHit = { title: string; url: string; snippet: string; source?: string };

const AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function strip(value: string) {
  return value
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#183;/g, "·")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchHtml(url: string) {
  const response = await fetch(url, {
    headers: {
      "user-agent": AGENT,
      accept: "text/html,application/xhtml+xml",
      "accept-language": "uk-UA,uk;q=0.9,en;q=0.8",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(15_000),
  });
  return response.text();
}

function duckUrl(href: string) {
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

function hitsFromDuck(html: string): SearchHit[] {
  const hits: SearchHit[] = [];
  const seen = new Set<string>();
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = match[1].match(/\bhref\s*=\s*("([^"]*)"|'([^']*)')/i);
    const raw = href?.[2] || href?.[3] || "";
    const url = duckUrl(raw);
    const title = strip(match[2]);
    if (!url || !title || seen.has(url) || title.length < 2) continue;
    seen.add(url);
    hits.push({ title: title.slice(0, 140), url, snippet: "", source: "duckduckgo" });
    if (hits.length >= 10) break;
  }
  return hits;
}

function decodeBingTarget(href: string) {
  const cleaned = href.replace(/&amp;/g, "&");
  try {
    const url = new URL(cleaned, "https://www.bing.com");
    const encoded = url.searchParams.get("u");
    if (encoded?.startsWith("a1")) {
      const decoded = Buffer.from(encoded.slice(2), "base64").toString("utf8");
      if (/^https?:\/\//i.test(decoded)) return decoded;
    }
    if (/^https?:\/\//i.test(cleaned) && !/bing\.com\/(ck|aclick|search)/i.test(cleaned)) {
      return cleaned;
    }
  } catch {
    return null;
  }
  return null;
}

function hitsFromBing(html: string): SearchHit[] {
  const hits: SearchHit[] = [];
  const seen = new Set<string>();
  const blocks = html.matchAll(/class="b_algo"[\s\S]*?(?=class="b_algo"|class="b_pag"|$)/gi);
  for (const blockMatch of blocks) {
    const block = blockMatch[0];
    const link = block.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>\s*<\/h2>/i);
    if (!link) continue;
    const url = decodeBingTarget(link[1]);
    const title = strip(link[2]);
    if (!url || !title || seen.has(url)) continue;
    const snippetMatch =
      block.match(/class="b_caption"[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i) ||
      block.match(/class="b_lineclamp\d*"[^>]*>([\s\S]*?)<\//i);
    const snippet = snippetMatch ? strip(snippetMatch[1]).slice(0, 220) : "";
    seen.add(url);
    hits.push({ title: title.slice(0, 140), url, snippet, source: "bing" });
    if (hits.length >= 10) break;
  }
  return hits;
}

async function searchBing(query: string): Promise<SearchHit[]> {
  const encoded = encodeURIComponent(query);
  const html = await fetchHtml(`https://www.bing.com/search?q=${encoded}&setlang=uk-ua`);
  return hitsFromBing(html);
}

async function searchDuck(query: string): Promise<SearchHit[]> {
  const encoded = encodeURIComponent(query);
  for (const url of [
    `https://lite.duckduckgo.com/lite/?q=${encoded}`,
    `https://html.duckduckgo.com/html/?q=${encoded}`,
  ]) {
    try {
      const html = await fetchHtml(url);
      if (/captcha|anomaly-modal|unfortunately/i.test(html) && !html.includes("result__a") && !html.includes("uddg=")) {
        continue;
      }
      const hits = hitsFromDuck(html);
      if (hits.length > 0) return hits;
    } catch {
      continue;
    }
  }
  return [];
}

export function searchProviderStatus() {
  return { bing: true, duckduckgo: true };
}

export async function searchWeb(query: string) {
  const q = query.trim().slice(0, 180);
  if (!q) return [] as SearchHit[];

  const providers: Array<() => Promise<SearchHit[]>> = [
    () => searchBing(q),
    () => searchDuck(q),
  ];

  for (const run of providers) {
    try {
      const hits = await run();
      if (hits.length > 0) return hits;
    } catch {
      continue;
    }
  }
  return [];
}
