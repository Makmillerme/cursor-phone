import net from "node:net";

import { Agent, fetch as loadUrl } from "undici";

import { youtubeCatalog } from "@/lib/frame-path";

export type YoutubeVideo = {
  id: string;
  title: string;
  author: string;
  length: string;
  views: string;
};

type Feed = { title: string; items: YoutubeVideo[] };

const DESKTOP =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const CLIENT = "2.20261206.00.00";
const MAX = 30;
const TTL = 3 * 60 * 1000;
const ipv4 = new Agent({ connect: { family: 4 } });

const TRENDING = [
  "https://yt.chocolatemoo53.com/api/v1/trending?type=default&region=UA",
  "https://yt.chocolatemoo53.com/api/v1/popular?region=UA",
];

const cache = new Map<string, { at: number; feed: Feed }>();

function empty(title = ""): Feed {
  return { title, items: [] };
}

function clock(total: number) {
  const seconds = Math.max(0, Math.floor(total));
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  if (hours > 0) return `${hours}:${String(minutes % 60).padStart(2, "0")}:${rest}`;
  return `${minutes}:${rest}`;
}

function decode(value: string) {
  return value
    .replace(/\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|(.))/g, (_, hex: string, uni: string, char: string) => {
      if (hex) return String.fromCharCode(parseInt(hex, 16));
      if (uni) return String.fromCharCode(parseInt(uni, 16));
      if (char === "n") return "\n";
      if (char === "r") return "\r";
      if (char === "t") return "\t";
      return char ?? "";
    })
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function textOf(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const record = value as Record<string, unknown>;
  if (typeof record.simpleText === "string") return record.simpleText.trim();
  if (!Array.isArray(record.runs)) return "";
  return record.runs
    .map((run) => (run && typeof run === "object" && typeof (run as { text?: unknown }).text === "string" ? (run as { text: string }).text : ""))
    .join("")
    .trim();
}

function titleOf(record: Record<string, unknown>) {
  for (const key of ["title", "headline"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    const text = textOf(value);
    if (text) return text;
  }
  return "";
}

function authorOf(record: Record<string, unknown>) {
  for (const key of ["ownerText", "shortBylineText", "longBylineText"]) {
    const text = textOf(record[key]);
    if (text) return text;
  }
  return typeof record.author === "string" ? record.author.trim() : "";
}

function lengthOf(record: Record<string, unknown>) {
  const text = textOf(record.lengthText);
  if (text) return text;
  const seconds = typeof record.lengthSeconds === "number" ? record.lengthSeconds : typeof record.lengthSeconds === "string" && /^\d+$/.test(record.lengthSeconds) ? Number(record.lengthSeconds) : 0;
  return seconds > 0 ? clock(seconds) : "";
}

function viewsOf(record: Record<string, unknown>) {
  for (const key of ["shortViewCountText", "viewCountText"]) {
    const text = textOf(record[key]);
    if (text) return text;
  }
  if (typeof record.viewCount === "number" && record.viewCount > 0) {
    return `${new Intl.NumberFormat("uk-UA").format(record.viewCount)} переглядів`;
  }
  return "";
}

function badgeDuration(node: unknown) {
  let found = "";
  const walk = (current: unknown) => {
    if (found || current == null || typeof current !== "object") return;
    if (!Array.isArray(current)) {
      const badge = (current as Record<string, unknown>).thumbnailBadgeViewModel;
      if (badge && typeof badge === "object") {
        const text = (badge as { text?: unknown }).text;
        if (typeof text === "string" && /^\d+:\d{2}(?::\d{2})?$/.test(text)) found = text;
      }
    }
    for (const value of Object.values(current)) walk(value);
  };
  walk(node);
  return found;
}

function rowBits(node: unknown) {
  const bits: string[] = [];
  const walk = (current: unknown) => {
    if (current == null || typeof current !== "object" || bits.length >= 3) return;
    if (Array.isArray(current)) {
      for (const entry of current) walk(entry);
      return;
    }
    const record = current as Record<string, unknown>;
    if (record.text && typeof record.text === "object") {
      const content = (record.text as { content?: unknown }).content;
      if (typeof content === "string" && content.trim()) bits.push(content.trim());
    }
    for (const [key, value] of Object.entries(record)) {
      if (key === "title" || key === "menuButton") continue;
      walk(value);
    }
  };
  walk(node);
  return bits;
}

function lockupVideo(record: Record<string, unknown>): YoutubeVideo | null {
  const model = record.lockupViewModel;
  if (!model || typeof model !== "object") return null;
  const lockup = model as Record<string, unknown>;
  const type = typeof lockup.contentType === "string" ? lockup.contentType : "";
  if (!type.includes("VIDEO") && !type.includes("SHORT")) return null;
  const id = typeof lockup.contentId === "string" ? lockup.contentId : "";
  if (!/^[\w-]{11}$/.test(id)) return null;
  const metadata = lockup.metadata;
  const view = metadata && typeof metadata === "object" ? (metadata as Record<string, unknown>).lockupMetadataViewModel : null;
  const title = view && typeof view === "object" ? textOf((view as Record<string, unknown>).title) || contentOf((view as Record<string, unknown>).title) : "";
  if (!title) return null;
  const bits = view && typeof view === "object" ? rowBits((view as Record<string, unknown>).metadata) : [];
  return {
    id,
    title: title.slice(0, 180),
    author: "",
    length: badgeDuration(lockup.contentImage),
    views: bits.slice(0, 2).join(" · ").slice(0, 48),
  };
}

function contentOf(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const content = (value as { content?: unknown }).content;
  return typeof content === "string" ? content.trim() : "";
}

function videosFrom(node: unknown) {
  const items: YoutubeVideo[] = [];
  const seen = new Set<string>();
  const add = (video: YoutubeVideo) => {
    if (seen.has(video.id) || items.length >= MAX) return;
    seen.add(video.id);
    items.push(video);
  };
  const walk = (current: unknown) => {
    if (items.length >= MAX || current == null) return;
    if (Array.isArray(current)) {
      for (const entry of current) walk(entry);
      return;
    }
    if (typeof current !== "object") return;
    const record = current as Record<string, unknown>;
    const lockup = lockupVideo(record);
    if (lockup) add(lockup);
    const id = typeof record.videoId === "string" ? record.videoId : "";
    const title = titleOf(record);
    if (/^[\w-]{11}$/.test(id) && title) {
      add({
        id,
        title: title.slice(0, 180),
        author: authorOf(record).slice(0, 80),
        length: lengthOf(record),
        views: viewsOf(record).slice(0, 48),
      });
    }
    for (const value of Object.values(record)) walk(value);
  };
  walk(node);
  return items;
}

function readJsString(source: string, start: number) {
  const quote = source[start];
  let raw = "";
  for (let i = start + 1; i < source.length; i += 1) {
    const char = source[i];
    if (char === "\\") {
      raw += char + (source[i + 1] ?? "");
      i += 1;
      continue;
    }
    if (char === quote) return raw;
    raw += char;
  }
  return raw;
}

function readObject(source: string, start: number) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < source.length; i += 1) {
    const char = source[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(start, i + 1)) as unknown;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function readInitial(html: string) {
  const marker = html.search(/ytInitialData\s*=/);
  if (marker < 0) return null;
  let index = html.indexOf("=", marker) + 1;
  while (index < html.length && /\s/.test(html[index])) index += 1;
  if (html[index] === "{") return readObject(html, index);
  if (html[index] === "'" || html[index] === '"') {
    try {
      return JSON.parse(decode(readJsString(html, index))) as unknown;
    } catch {
      return null;
    }
  }
  return null;
}

function pageTitle(html: string) {
  const match = html.match(/<title>([^<]{1,180})<\/title>/i);
  if (!match) return "";
  return decode(match[1]).replace(/\s+-\s+YouTube\s*$/i, "").trim();
}

async function request(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) {
  const target = new URL(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    return await loadUrl(url, {
      method: init?.method ?? "GET",
      headers: init?.headers,
      body: init?.body,
      redirect: "follow",
      signal: controller.signal,
      dispatcher: net.isIP(target.hostname) ? undefined : ipv4,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function searchInnertube(query: string) {
  const response = await request("https://www.youtube.com/youtubei/v1/search?prettyPrint=false", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": DESKTOP,
      "accept-language": "uk",
      "x-youtube-client-name": "1",
      "x-youtube-client-version": CLIENT,
    },
    body: JSON.stringify({
      context: { client: { clientName: "WEB", clientVersion: CLIENT, hl: "uk", gl: "UA" } },
      query,
    }),
  });
  if (response.status >= 400) return [];
  return videosFrom(await response.json());
}

async function trending() {
  for (const url of TRENDING) {
    try {
      const response = await request(url, { headers: { accept: "application/json", "user-agent": DESKTOP } });
      if (response.status >= 400) continue;
      const items = videosFrom(await response.json());
      if (items.length > 0) return items;
    } catch {
      continue;
    }
  }
  return [];
}

function videosPage(url: URL) {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (/^\/@[^/]+$/.test(path) || /^\/(?:channel|c|user)\/[^/]+$/.test(path)) {
    return `${url.origin}${path}/videos`;
  }
  return url.toString();
}

async function readPage(target: string) {
  const response = await request(videosPage(new URL(target)), {
    headers: { "user-agent": DESKTOP, accept: "text/html", "accept-language": "uk" },
  });
  if (response.status >= 400) return empty();
  const html = await response.text();
  const source = html.length > 5_000_000 ? html.slice(0, 5_000_000) : html;
  return { title: pageTitle(source), items: videosFrom(readInitial(source)) };
}

function kindOf(url: URL) {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const query = path === "/results" ? (url.searchParams.get("search_query") || url.searchParams.get("q") || "").trim() : "";
  if (query) return { kind: "search" as const, query: query.slice(0, 120), path };
  if (path === "/" || path === "/feed/trending" || path === "/feed/explore") return { kind: "home" as const, query: "", path };
  return { kind: "page" as const, query: "", path };
}

export async function loadYoutubeFeed(target: string, fresh = false) {
  if (!youtubeCatalog(target)) return empty();
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return empty();
  }
  const key = `${url.origin}${url.pathname}${url.search}`;
  const known = cache.get(key);
  if (!fresh && known && Date.now() - known.at < TTL) return known.feed;

  const kind = kindOf(url);
  let feed = empty();
  try {
    if (kind.kind === "search") feed = { title: kind.query, items: await searchInnertube(kind.query) };
    else if (kind.kind === "home") feed = { title: "Популярне", items: await trending() };
    else feed = await readPage(url.toString());
  } catch {
    feed = empty(kind.kind === "home" ? "Популярне" : kind.query);
  }
  if (feed.items.length > 0) cache.set(key, { at: Date.now(), feed });
  return feed;
}
