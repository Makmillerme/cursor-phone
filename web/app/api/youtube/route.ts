import { loadYoutubeFeed } from "@/lib/youtube-feed";

export async function GET(request: Request) {
  const current = new URL(request.url);
  const target = current.searchParams.get("url")?.trim() ?? "";
  const fresh = current.searchParams.get("fresh") === "1";
  try {
    const feed = await loadYoutubeFeed(target, fresh);
    return Response.json(feed, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ title: "", items: [] }, { headers: { "cache-control": "no-store" } });
  }
}
