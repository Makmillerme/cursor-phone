import { publishBrowser, subscribeBrowser, type BrowserCommand } from "@/lib/browser-hub";
import { startDashboardWatch } from "@/lib/dashboard-watch";
import { resolveAddress } from "@/lib/local-url";

export async function POST(request: Request) {
  let url = "";
  let reveal = true;
  try {
    const body = (await request.json()) as { url?: unknown; reveal?: unknown };
    if (typeof body.url !== "string" || body.url.trim().length === 0 || body.url.length > 2000) {
      return Response.json({ error: "Немає адреси" }, { status: 400 });
    }
    const resolved = resolveAddress(body.url);
    if (!resolved) return Response.json({ error: "Адресу не розпізнано" }, { status: 400 });
    url = resolved;
    if (typeof body.reveal === "boolean") reveal = body.reveal;
  } catch {
    return Response.json({ error: "Немає адреси" }, { status: 400 });
  }
  publishBrowser({ url, reveal });
  return Response.json({ url, reveal });
}

export function GET(request: Request) {
  startDashboardWatch();
  const encoder = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (command: BrowserCommand) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(command)}\n\n`));
        } catch {
          stop();
        }
      };
      const unsubscribe = subscribeBrowser(send);
      const timer = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          stop();
        }
      }, 20000);
      stop = () => {
        clearInterval(timer);
        unsubscribe();
      };
      request.signal.addEventListener("abort", stop);
    },
    cancel() {
      stop();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
    },
  });
}
