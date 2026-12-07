import { searchWeb } from "@/lib/web-search";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q") ?? "";
  if (query.trim().length === 0 || query.length > 180) {
    return Response.json({ results: [] });
  }
  try {
    const results = await searchWeb(query);
    return Response.json({ results }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ results: [], error: "Пошук не відповів" }, { status: 200 });
  }
}
