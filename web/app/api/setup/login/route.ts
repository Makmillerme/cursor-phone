import { agentAuthStatus, startAgentLogin } from "@/lib/agent-cli";
import { refreshCli } from "@/lib/cli-status";
import { firstHttpUrl, openExternalUrl } from "@/lib/open-external";

export async function GET() {
  const auth = await agentAuthStatus();
  return Response.json(auth);
}

function sseData(payload: unknown) {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

export async function POST() {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      let opened = false;
      let finished = false;
      const send = (text: string) => {
        if (finished) return;
        controller.enqueue(encoder.encode(sseData({ type: "out", text })));
        if (opened) return;
        const url = firstHttpUrl(text);
        if (!url) return;
        opened = true;
        openExternalUrl(url);
        controller.enqueue(encoder.encode(sseData({ type: "url", url })));
      };
      const finish = async (code: number) => {
        if (finished) return;
        finished = true;
        const snap = await refreshCli(true);
        const auth = { loggedIn: snap.loggedIn, email: snap.email, raw: "" };
        controller.enqueue(encoder.encode(sseData({ type: "done", code, auth })));
        controller.close();
      };
      void (async () => {
        let stopLogin: (() => void) | null = null;
        let pollTimer: ReturnType<typeof setInterval> | null = null;
        try {
          send("Starting agent login...\n");
          const session = await startAgentLogin(send);
          stopLogin = () => session.stop();
          pollTimer = setInterval(() => {
            void (async () => {
              if (finished) return;
              const auth = await agentAuthStatus();
              if (!auth.loggedIn) return;
              stopLogin?.();
              if (pollTimer) clearInterval(pollTimer);
              pollTimer = null;
              await finish(0);
            })();
          }, 2000);
          const code = await session.done.catch((error: unknown) => {
            if (finished) return 0;
            throw error;
          });
          if (!finished) await finish(code);
        } catch (error) {
          if (finished) return;
          const message = error instanceof Error ? error.message : String(error);
          send(`\n${message}\n`);
          await finish(1);
        } finally {
          if (pollTimer) clearInterval(pollTimer);
          stopLogin?.();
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
