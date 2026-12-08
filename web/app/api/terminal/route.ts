import { spawn } from "node:child_process";

import { requireWorkspace } from "@/lib/runtime-config";

export async function POST(request: Request) {
  let command = "";
  try {
    const body = (await request.json()) as { command?: unknown };
    command = typeof body.command === "string" ? body.command.trim() : "";
  } catch {
    command = "";
  }

  if (!command) {
    return Response.json({ error: "Порожня команда" }, { status: 400 });
  }

  let cwd: string;
  try {
    cwd = requireWorkspace();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не обрано робочу директорію";
    return Response.json({ error: message }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const send = (text: string) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "out", text })}\n\n`),
        );
      };

      const child = spawn("bash", ["--noprofile", "--norc", "-c", command], {
        cwd,
        env: process.env,
      });

      let closed = false;
      const finish = (code: number) => {
        if (closed) return;
        closed = true;
        clearTimeout(timer);
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "done", code })}\n\n`,
          ),
        );
        controller.close();
      };

      const timer = setTimeout(() => {
        send("\nЧас команди вичерпано.\n");
        child.kill("SIGKILL");
      }, 30_000);

      child.stdout.on("data", (chunk: Buffer) => send(chunk.toString("utf8")));
      child.stderr.on("data", (chunk: Buffer) => send(chunk.toString("utf8")));
      child.on("error", (error) => {
        send(`\n${error.message}\n`);
        finish(1);
      });
      child.on("close", (code) => finish(code ?? 1));
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
