import { acpUpdateLog } from "@/lib/acp-host";
import {
  ensureAgentShell,
  listPtys,
  openPty,
  ptyClose,
  ptyInput,
  ptyResize,
  ptySnapshots,
  sendUserCommand,
  subscribePty,
  subscribePtyRegistry,
} from "@/lib/pty-hub";

export async function POST(request: Request) {
  let body: {
    action?: string;
    id?: string;
    data?: string;
    rows?: number;
    cols?: number;
    submit?: boolean;
  } = {};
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
    if (body.action === "list") {
      return Response.json({ terminals: listPtys() });
    }
    if (body.action === "ensure-shell") {
      ensureAgentShell();
      return Response.json({ terminals: listPtys() });
    }
    if (body.action === "send") {
      const id = sendUserCommand(
        typeof body.data === "string" ? body.data : "",
        body.id,
        body.submit !== false,
      );
      return Response.json({ ok: true, id });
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
  const url = new URL(request.url);
  if (url.searchParams.get("list") === "1") {
    return Response.json({ terminals: listPtys() });
  }

  if (url.searchParams.get("acp") === "1") {
    return Response.json({ updates: acpUpdateLog() });
  }

  if (url.searchParams.get("output") === "1") {
    try {
      const id = url.searchParams.get("id") || undefined;
      return Response.json({ terminals: ptySnapshots(id) });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Термінал не знайдено";
      return Response.json({ error: message }, { status: 404 });
    }
  }

  if (url.searchParams.get("watch") === "1") {
    const encoder = new TextEncoder();
    let unsubscribe = () => {};
    const stream = new ReadableStream({
      start(controller) {
        const push = () => {
          try {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ terminals: listPtys() })}\n\n`),
            );
          } catch {
            unsubscribe();
          }
        };
        unsubscribe = subscribePtyRegistry(push);
        push();
        request.signal.addEventListener("abort", () => unsubscribe());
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

  const id = url.searchParams.get("id") ?? "";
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
