import { readSlashCatalog } from "@/lib/slash-catalog";

export async function GET() {
  try {
    return Response.json({ commands: await readSlashCatalog() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося прочитати команди";
    return Response.json({ error: message }, { status: 500 });
  }
}
