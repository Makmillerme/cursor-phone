import { publishBrowser } from "@/lib/browser-hub";
import { resolveAddress } from "@/lib/local-url";
import { listPtys, ptySnapshots, sendUserCommand } from "@/lib/pty-hub";

type Rpc = {
  jsonrpc?: string;
  id?: unknown;
  method?: string;
  params?: {
    name?: string;
    arguments?: Record<string, unknown>;
    protocolVersion?: string;
  };
};

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

const TOOLS = [
  {
    name: "open_page",
    description:
      "Open a page in the user's Cursor Mobile browser tab. Use for sites, local servers, and MCP web UIs (Serena dashboard, MCP Inspector). Never use the system browser. Pass an absolute http(s) URL or a host such as localhost:24282.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "http(s) URL or host to open" },
        reveal: {
          type: "boolean",
          description: "Switch the phone to the browser tab. Defaults to true.",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "list_terminals",
    description:
      "List the Cursor Mobile in-app Terminal tabs (user shells, the Cursor CLI agent shell, and agent command tabs). Do not look at Cursor Desktop ~/.cursor/projects/*/terminals.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "read_terminal",
    description:
      "Read recent output from a Cursor Mobile Terminal tab. Omit id to read every open tab.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Tab id from list_terminals. Omit to read all tabs." },
      },
    },
  },
  {
    name: "send_terminal",
    description:
      "Type into a Cursor Mobile Terminal tab. Omit id for the first running user shell. The agent shell tab is read-only.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        data: { type: "string" },
        submit: { type: "boolean", description: "Append Enter. Defaults to true." },
      },
      required: ["data"],
    },
  },
];

function formatTerminals(
  terminals: {
    kind: string;
    title: string;
    running: boolean;
    id: string;
    command?: string | null;
    output?: string;
  }[],
  withOutput: boolean,
) {
  if (terminals.length === 0) {
    return "No Cursor Mobile Terminal tabs are open.";
  }
  return terminals
    .map((item) => {
      const state = item.running ? "running" : "exited";
      const command = item.command ? ` cmd=${item.command}` : "";
      const head = `${item.kind}\t${item.title}\t${state}\tid=${item.id}${command}`;
      if (!withOutput) return head;
      const output = String(item.output || "").trimEnd() || "(empty)";
      return `${head}\n${output}`;
    })
    .join("\n\n");
}

function ok(id: unknown, result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function toolError(text: string): ToolResult {
  return { content: [{ type: "text", text }], isError: true };
}

async function callTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  if (name === "open_page") {
    const resolved = resolveAddress(String(args.url || ""));
    if (!resolved) return toolError("No address");
    publishBrowser({ url: resolved, reveal: args.reveal !== false });
    return { content: [{ type: "text", text: `Opened ${resolved} in the phone browser.` }] };
  }
  if (name === "list_terminals") {
    return { content: [{ type: "text", text: formatTerminals(listPtys(), false) }] };
  }
  if (name === "read_terminal") {
    const id = typeof args.id === "string" ? args.id.trim() : "";
    return {
      content: [{ type: "text", text: formatTerminals(ptySnapshots(id || undefined), true) }],
    };
  }
  if (name === "send_terminal") {
    const data = String(args.data || "");
    if (!data) return toolError("data is required");
    const id = sendUserCommand(
      data,
      typeof args.id === "string" && args.id.trim() ? args.id.trim() : undefined,
      args.submit !== false,
    );
    return { content: [{ type: "text", text: `Typed into Cursor Mobile terminal id=${id}.` }] };
  }
  return toolError("Unknown tool");
}

/** Handle one JSON-RPC MCP message. Returns null for notifications (no HTTP body). */
export async function handlePhoneMcp(message: Rpc) {
  const method = message.method || "";
  const id = message.id;
  if (id == null && method.startsWith("notifications/")) return null;
  if (method === "initialize") {
    const requested = message.params?.protocolVersion;
    return ok(id, {
      protocolVersion: requested || "2025-03-26",
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "cursor-mobile", version: "1.2.0" },
    });
  }
  if (method === "tools/list") return ok(id, { tools: TOOLS });
  if (method === "ping") return ok(id, {});
  if (method === "resources/list") return ok(id, { resources: [] });
  if (method === "prompts/list") return ok(id, { prompts: [] });
  if (method === "tools/call") {
    const name = message.params?.name || "";
    const args = message.params?.arguments || {};
    try {
      return { jsonrpc: "2.0", id: id ?? null, result: await callTool(name, args) };
    } catch (error) {
      const text = error instanceof Error ? error.message : "Phone tool failed";
      return { jsonrpc: "2.0", id: id ?? null, result: toolError(text) };
    }
  }
  if (id == null) return null;
  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

export function mcpCorsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept, MCP-Session-Id, MCP-Protocol-Version",
    "Access-Control-Expose-Headers": "MCP-Session-Id",
  };
}
