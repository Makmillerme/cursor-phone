import { readCatalog } from "@/lib/model-catalog";

export async function GET() {
  try {
    return Response.json(await readCatalog());
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося прочитати моделі";
    return Response.json({ error: message }, { status: 500 });
  }
}
