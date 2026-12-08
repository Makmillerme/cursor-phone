import { browseAbsolute, defaultBrowsePath } from "@/lib/fs-browse";
import { workspaceSuggestion } from "@/lib/runtime-config";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const hasPath = url.searchParams.has("path");
  const raw = url.searchParams.get("path");
  // No ?path → start at suggestion. ?path= → filesystem roots / drives.
  const target = hasPath ? (raw ?? "") : workspaceSuggestion() || defaultBrowsePath();
  try {
    const directory = await browseAbsolute(target);
    return Response.json(directory);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося відкрити теку";
    return Response.json({ error: message }, { status: 400 });
  }
}
