import { pickFolderNative } from "@/lib/folder-pick";
import { workspaceSuggestion } from "@/lib/runtime-config";

export async function POST(request: Request) {
  let start = workspaceSuggestion();
  try {
    const body = (await request.json()) as { start?: unknown };
    if (typeof body.start === "string" && body.start.trim()) start = body.start.trim();
  } catch {
    // optional body
  }

  try {
    const path = await pickFolderNative(start);
    if (!path) return Response.json({ cancelled: true, path: null });
    return Response.json({ cancelled: false, path });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося відкрити діалог";
    return Response.json({ error: message }, { status: 500 });
  }
}
