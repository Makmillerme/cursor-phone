import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";

import { setLocalWorkspace, targetLabel } from "@/lib/workspace-target";
import { assertAllowedWorkspacePath } from "@/lib/workspace-roots";

function run(file: string, args: string[], cwd: string) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(file, args, { cwd, windowsHide: true, shell: false });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

export async function POST(request: Request) {
  let body: { url?: string; parent?: string; name?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }
  const url = body.url?.trim() ?? "";
  const parent = body.parent?.trim() ?? "";
  if (!url || !parent) {
    return Response.json({ error: "Потрібні url і parent" }, { status: 400 });
  }

  try {
    const allowed = await assertAllowedWorkspacePath(parent);
    await mkdir(allowed.absolute, { recursive: true });
    const guessed =
      body.name?.trim() ||
      url
        .replace(/\.git$/i, "")
        .split("/")
        .filter(Boolean)
        .at(-1) ||
      "repo";
    const dest = path.join(/*turbopackIgnore: true*/ allowed.absolute, guessed);
    const result = await run("git", ["clone", url, dest], allowed.absolute);
    if (result.code !== 0) {
      return Response.json(
        { error: (result.stderr || result.stdout || "git clone не вдався").trim().slice(0, 500) },
        { status: 400 },
      );
    }
    const target = setLocalWorkspace(dest);
    return Response.json({
      workspace: target.path,
      target,
      label: targetLabel(target),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не вдалося клонувати";
    return Response.json({ error: message }, { status: 400 });
  }
}
