import { searchProviderStatus, searchWeb } from "@/lib/web-search";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q") ?? "";
  if (query.trim().length === 0 || query.length > 180) {
    return Response.json({ results: [], providers: searchProviderStatus() });
  }
  try {
    const results = await searchWeb(query);
    const source = results[0]?.source ?? null;
    return Response.json(
      { results, source, providers: searchProviderStatus() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { results: [], error: "Пошук не відповів", providers: searchProviderStatus() },
      { status: 200 },
    );
  }
}
