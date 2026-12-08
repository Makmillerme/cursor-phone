import { recordGuiChange } from "@/lib/phone-change-log";
import {
  listDirectory,
  mutateWorkspace,
  readWorkspaceFile,
  readWorkspaceMedia,
  writeWorkspaceFile,
  type FileOp,
} from "@/lib/workspace";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const relativePath = url.searchParams.get("path") ?? "";
  const preview = url.searchParams.get("preview") === "1";
  const edit = url.searchParams.get("edit") === "1";
  const media = url.searchParams.get("media") === "1";
  const fresh = url.searchParams.get("fresh") === "1";

  try {
    if (media) {
      const file = await readWorkspaceMedia(relativePath);
      return new Response(new Uint8Array(file.bytes), {
        headers: {
          "Content-Type": file.mime,
          "Cache-Control": "private, max-age=60",
          "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.path.split("/").pop() || "image")}`,
        },
      });
    }
    if (preview || edit) {
      const file = await readWorkspaceFile(relativePath, { forEdit: edit });
      return Response.json(file);
    }
    const directory = await listDirectory(relativePath, { force: fresh });
    return Response.json(directory);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося прочитати теку";
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    op?: string;
    path?: string;
    name?: string;
    content?: string;
  };
  if (body.op === "write") {
    if (typeof body.content !== "string") {
      return Response.json({ error: "Немає вмісту" }, { status: 400 });
    }
    try {
      await writeWorkspaceFile(body.path ?? "", body.content);
      recordGuiChange("file", `wrote ${body.path ?? ""}`);
      return Response.json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Операція не вдалась";
      return Response.json({ error: message }, { status: 400 });
    }
  }
  const ops: FileOp[] = ["create-file", "create-dir", "rename"];
  if (!body.op || !ops.includes(body.op as FileOp)) {
    return Response.json({ error: "Невідома операція" }, { status: 400 });
  }
  try {
    await mutateWorkspace(body.op as FileOp, body.path ?? "", body.name ?? "");
    recordGuiChange("file", `${body.op} ${body.path ?? ""} ${body.name ?? ""}`.trim());
    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Операція не вдалась";
    return Response.json({ error: message }, { status: 400 });
  }
}
