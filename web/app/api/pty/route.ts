import { openPty, ptyClose, ptyInput, ptyResize, subscribePty } from "@/lib/pty-hub";

export async function POST(request: Request) {
  let body: { action?: string; id?: string; data?: string; rows?: number; cols?: number } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  try {
    if (body.action === "open") {
      const id = openPty(body.rows ?? 24, body.cols ?? 80);
      return Response.json({ id });
    }
    if (!body.id) return Response.json({ error: "Немає термінала" }, { status: 400 });
    if (body.action === "input") {
      ptyInput(body.id, typeof body.data === "string" ? body.data : "");
      return Response.json({ ok: true });
    }
    if (body.action === "resize") {
      ptyResize(body.id, body.rows ?? 24, body.cols ?? 80);
      return Response.json({ ok: true });
    }
    if (body.action === "close") {
      ptyClose(body.id);
      return Response.json({ ok: true });
    }
    return Response.json({ error: "Невідомий запит" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Помилка термінала";
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const encoder = new TextEncoder();
  let unsubscribe = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text })}\n\n`));
        } catch {
          unsubscribe();
        }
      };
      const subscription = subscribePty(id, send);
      if (!subscription) {
        send("\r\n[термінал не знайдено]\r\n");
        controller.close();
        return;
      }
      unsubscribe = subscription.unsubscribe;
      if (subscription.replay) send(subscription.replay);
      request.signal.addEventListener("abort", () => {
        unsubscribe();
      });
    },
    cancel() {
      unsubscribe();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
