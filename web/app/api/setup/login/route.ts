import { agentAuthStatus, startAgentLogin } from "@/lib/agent-cli";

export async function GET() {
  const auth = await agentAuthStatus();
  return Response.json(auth);
}

export async function POST() {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const send = (text: string) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "out", text })}\n\n`));
      };
      void (async () => {
        try {
          send("Запускаю agent login…\n");
          const code = await startAgentLogin(send);
          const auth = await agentAuthStatus();
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ type: "done", code, auth })}\n\n`,
            ),
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          send(`\n${message}\n`);
          const auth = await agentAuthStatus();
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type: "done", code: 1, auth })}\n\n`),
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
