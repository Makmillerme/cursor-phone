import { listDirectory, readWorkspaceFile } from "@/lib/workspace";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const relativePath = url.searchParams.get("path") ?? "";
  const preview = url.searchParams.get("preview") === "1";

  try {
    if (preview) {
      const file = await readWorkspaceFile(relativePath);
      return Response.json(file);
    }
    const directory = await listDirectory(relativePath);
    return Response.json(directory);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося прочитати теку";
    return Response.json({ error: message }, { status: 400 });
  }
}
