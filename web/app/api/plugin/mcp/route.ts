import { handlePhoneMcp, mcpCorsHeaders } from "@/lib/phone-mcp";

function withCors(response: Response) {
  const headers = mcpCorsHeaders();
  for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
  return response;
}

export function OPTIONS() {
  return withCors(new Response(null, { status: 204 }));
}

export function GET() {
  return withCors(
    new Response(null, {
      status: 405,
      headers: { Allow: "POST, DELETE, OPTIONS" },
    }),
  );
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return withCors(
      Response.json(
        { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
        { status: 400 },
      ),
    );
  }
  const messages = Array.isArray(body) ? body : [body];
  const replies = [];
  for (const item of messages) {
    const reply = await handlePhoneMcp(
      item && typeof item === "object" ? (item as { method?: string; id?: unknown }) : {},
    );
    if (reply) replies.push(reply);
  }
  if (replies.length === 0) return withCors(new Response(null, { status: 202 }));
  const payload = Array.isArray(body) ? replies : replies[0];
  return withCors(Response.json(payload));
}

export function DELETE() {
  return withCors(new Response(null, { status: 204 }));
}
