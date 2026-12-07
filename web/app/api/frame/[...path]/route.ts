import net from "node:net";

import { Agent, fetch as loadUrl } from "undici";

import { framePath, rewriteCss, rewriteHtml, rewriteSvg, targetFromProxyUrl, youtubeEmbed } from "@/lib/frame-path";

const UA =
  "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

const TEXT_LIMIT = 8_000_000;
const BODY_LIMIT = 8_000_000;
const ipv4 = new Agent({ connect: { family: 4 } });

function bridge(message: object) {
  const payload = JSON.stringify(message).replace(/</g, "\\u003c");
  const html = `<!doctype html><html><head><meta charset="utf-8"></head><body><script>parent.postMessage(${payload}, location.origin)</script></body></html>`;
  return new Response(html, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

function isGoogle(target: URL) {
  return /(^|\.)google\.[a-z.]+$/i.test(target.hostname);
}

function handoff(target: URL) {
  if (youtubeEmbed(target.toString())) return bridge({ type: "cursor-phone-browse", url: target.toString() });
  if (!isGoogle(target)) return null;
  if (target.pathname === "/url" || target.pathname === "/imgres") {
    const dest = target.searchParams.get("q") || target.searchParams.get("url") || target.searchParams.get("imgurl");
    if (dest && /^https?:\/\//i.test(dest)) {
      try {
        return bridge({ type: "cursor-phone-browse", url: new URL(dest).toString() });
      } catch {
        return null;
      }
    }
  }
  if (target.pathname === "/search" || target.pathname === "/webhp") {
    const query = target.searchParams.get("q")?.trim() ?? "";
    if (query) return bridge({ type: "cursor-phone-search", query: query.slice(0, 180) });
  }
  return null;
}

function fail(message: string, status = 502) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#111;color:#eee;font-family:monospace;padding:24px">${message}</body></html>`;
  return new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

function kindOf(type: string) {
  const value = type.toLowerCase();
  if (value.includes("text/html") || value.includes("application/xhtml")) return "html";
  if (value.includes("text/css")) return "css";
  if (value.includes("image/svg")) return "svg";
  return "";
}

function passHeaders(response: Response, extra?: Record<string, string>) {
  const headers = new Headers();
  const type = response.headers.get("content-type");
  if (type) headers.set("content-type", type);
  for (const name of ["accept-ranges", "content-range", "content-length"]) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set("cache-control", extra?.["cache-control"] ?? "private, max-age=120");
  headers.set("x-content-type-options", "nosniff");
  if (extra) {
    for (const [key, value] of Object.entries(extra)) headers.set(key, value);
  }
  return headers;
}

async function render(request: Request) {
  let target: URL;
  try {
    target = targetFromProxyUrl(request.url);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Невірна адреса";
    return fail(message, 400);
  }
  const handed = handoff(target);
  if (handed) return handed;

  const headers = new Headers();
  headers.set("user-agent", UA);
  headers.set("accept", request.headers.get("accept") || "*/*");
  headers.set("accept-language", request.headers.get("accept-language") || "uk,en;q=0.8");
  headers.set("referer", `${target.origin}/`);
  const range = request.headers.get("range");
  if (range) headers.set("range", range);

  const method = request.method.toUpperCase();
  let body: ArrayBuffer | undefined;
  if (method !== "GET" && method !== "HEAD") {
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > BODY_LIMIT) return fail("Завеликий запит", 413);
    body = bytes;
    const type = request.headers.get("content-type");
    if (type) headers.set("content-type", type);
  }

  let response: Awaited<ReturnType<typeof loadUrl>> | null = null;
  for (let attempt = 0; attempt < 2 && !response; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      response = await loadUrl(target, {
        method,
        headers,
        body,
        redirect: "manual",
        signal: controller.signal,
        dispatcher: net.isIP(target.hostname) ? undefined : ipv4,
      });
    } catch {
      response = null;
    } finally {
      clearTimeout(timer);
    }
  }
  if (!response) return fail("Сторінка не відкрилась");
  const upstream = response as unknown as Response;

  if (upstream.status >= 300 && upstream.status < 400) {
    const location = upstream.headers.get("location");
    if (!location) return fail("Сайт не перенаправив");
    try {
      await upstream.body?.cancel();
      const next = new URL(location, target).toString();
      return new Response(null, {
        status: upstream.status,
        headers: { location: framePath(next), "cache-control": "no-store" },
      });
    } catch {
      return fail("Сайт не перенаправив");
    }
  }

  const type = upstream.headers.get("content-type") ?? "";
  const kind = kindOf(type);
  if (!kind || method === "HEAD") {
    return new Response(upstream.body, { status: upstream.status, headers: passHeaders(upstream) });
  }

  const declared = Number(upstream.headers.get("content-length") || 0);
  if (declared > TEXT_LIMIT) {
    return new Response(upstream.body, { status: upstream.status, headers: passHeaders(upstream) });
  }
  const text = await upstream.text();
  const page = upstream.url || target.toString();
  const source = text.slice(0, TEXT_LIMIT);
  const rewritten = kind === "css" ? rewriteCss(source, page) : kind === "svg" ? rewriteSvg(source, page) : rewriteHtml(source, page);
  const contentType = kind === "css" ? "text/css; charset=utf-8" : "text/html; charset=utf-8";
  const svgType = kind === "svg";
  return new Response(rewritten, {
    status: upstream.status,
    headers: {
      "content-type": svgType ? type || "image/svg+xml" : contentType,
      "cache-control": kind === "html" ? "no-store" : "private, max-age=120",
      "x-content-type-options": "nosniff",
    },
  });
}

type Context = { params: Promise<{ path: string[] }> };

function handle(request: Request, context: Context) {
  return context.params.then(() => render(request));
}

export function GET(request: Request, context: Context) {
  return handle(request, context);
}

export function HEAD(request: Request, context: Context) {
  return handle(request, context);
}

export function POST(request: Request, context: Context) {
  return handle(request, context);
}

export function PUT(request: Request, context: Context) {
  return handle(request, context);
}

export function PATCH(request: Request, context: Context) {
  return handle(request, context);
}

export function DELETE(request: Request, context: Context) {
  return handle(request, context);
}
