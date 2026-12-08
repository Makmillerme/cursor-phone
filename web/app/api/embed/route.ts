import net from "node:net";

import { Agent, fetch as loadUrl } from "undici";

import { allowsEmbed } from "@/lib/frame-path";

const ipv4 = new Agent({ connect: { family: 4 } });

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

type Entry = { embed: boolean; at: number };

const cache = new Map<string, Entry>();

export async function GET(request: Request) {
  const current = new URL(request.url);
  const target = current.searchParams.get("url")?.trim() ?? "";
  let page: URL;
  try {
    page = new URL(target);
  } catch {
    return Response.json({ embed: false }, { headers: { "cache-control": "no-store" } });
  }
  if (page.protocol !== "http:" && page.protocol !== "https:") {
    return Response.json({ embed: false }, { headers: { "cache-control": "no-store" } });
  }

  const known = cache.get(page.toString());
  if (known && Date.now() - known.at < 10 * 60 * 1000) {
    return Response.json({ embed: known.embed }, { headers: { "cache-control": "no-store" } });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  let embed = false;
  let challenge = false;
  try {
    const response = await loadUrl(page, {
      method: "GET",
      redirect: "follow",
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml" },
      signal: controller.signal,
      dispatcher: net.isIP(page.hostname) ? undefined : ipv4,
    });
    challenge = response.headers.get("cf-mitigated")?.toLowerCase().includes("challenge") ?? false;
    await response.body?.cancel();
    // Challenge responses often advertise XFO of the interstitial, not the real site.
    // Do not cache that as a permanent "proxy only" decision.
    if (!challenge) {
      embed = allowsEmbed(
        response.headers.get("x-frame-options"),
        response.headers.get("content-security-policy"),
        current.origin,
      );
    }
  } catch {
    embed = false;
  } finally {
    clearTimeout(timer);
  }
  if (!challenge) {
    cache.set(page.toString(), { embed, at: Date.now() });
  }
  return Response.json({ embed, challenge }, { headers: { "cache-control": "no-store" } });
}
