import { installAgentCommand, killCursorAgentProcesses, streamProcess, tryAgentUpdate } from "@/lib/agent-cli";
import { stopAllSessions } from "@/lib/agent-session";
import { closeAllPtys } from "@/lib/pty-hub";

export async function POST(request: Request) {
  let mode = "install";
  try {
    const body = (await request.json()) as { mode?: string };
    if (body.mode === "update") mode = "update";
  } catch {
    mode = "install";
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      let lastProgress = 4;
      const send = (text: string) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "out", text })}\n\n`));
      };
      const progress = (value: number) => {
        const next = Math.max(lastProgress, Math.min(99, Math.round(value)));
        lastProgress = next;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "progress", value: next })}\n\n`));
      };
      const onChunk = (text: string) => {
        send(text);
        const percents = [...text.matchAll(/(\d{1,3})\s*%/g)].map((item) => Number(item[1]));
        const found = percents.filter((item) => item >= 0 && item <= 100).at(-1);
        if (found !== undefined) progress(Math.max(18, Math.min(95, found)));
        else progress(Math.min(90, lastProgress + 3));
      };
      void (async () => {
        try {
          progress(6);
          send(mode === "update" ? "Зупиняю агента перед оновленням…\n" : "Встановлення Cursor CLI…\n");
          stopAllSessions();
          closeAllPtys();
          await killCursorAgentProcesses();
          progress(14);
          const code =
            mode === "update"
              ? await tryAgentUpdate(onChunk)
              : await streamProcess(installAgentCommand().file, installAgentCommand().args, onChunk);
          progress(code === 0 ? 100 : lastProgress);
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type: "done", code })}\n\n`),
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          send(`\n${message}\n`);
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type: "done", code: 1 })}\n\n`),
          );
        } finally {
          controller.close();
        }
      })();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
