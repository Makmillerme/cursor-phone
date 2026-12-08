import { mcpCorsHeaders } from "@/lib/phone-mcp";

function resourceUrl(request: Request) {
  const url = new URL(request.url);
  return `${url.origin}/api/plugin/mcp`;
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: mcpCorsHeaders() });
}

export function GET(request: Request) {
  return Response.json(
    { resource: resourceUrl(request) },
    { headers: { ...mcpCorsHeaders(), "Content-Type": "application/json" } },
  );
}
