let buffer = "";
let framed = false;

const API = (process.env.CURSOR_MOBILE_API || process.env.CURSOR_PHONE_API || "http://127.0.0.1:3000").replace(/\/+$/, "");

function send(message) {
  const body = JSON.stringify(message);
  if (framed) {
    process.stdout.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
    return;
  }
  process.stdout.write(`${body}\n`);
}

function result(id, value) {
  send({ jsonrpc: "2.0", id, result: value });
}

const tools = [
  {
    name: "open_page",
    description:
      "Open a page in the user's Cursor Mobile browser tab. Use when they ask to open, show, visit, or search a site, when a local server should be viewed, and for MCP web UIs (Serena dashboard, MCP Inspector, similar localhost dashboards). Never send the user to the system browser. Pass an absolute http(s) URL or a host such as localhost:24282.",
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
      "List the Cursor Mobile in-app Terminal tabs (user shells, the Cursor CLI agent shell, and agent command tabs). This is the user's terminal. Do not look at Cursor Desktop ~/.cursor/projects/*/terminals.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "read_terminal",
    description:
      "Read recent output from a Cursor Mobile Terminal tab. Omit id to read every open tab. Use this when the user asks what is on screen in the terminal.",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "Tab id from list_terminals. Omit to read all tabs.",
        },
      },
    },
  },
  {
    name: "send_terminal",
    description:
      "Type into a Cursor Mobile Terminal tab (the user's in-app terminal). Use this to run commands the user should see, such as hello world. Omit id to use the first running user shell (opens one if needed). The agent shell tab is read-only — do not send there.",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "Tab id from list_terminals. Omit for the first running user shell.",
        },
        data: {
          type: "string",
          description: "Keystrokes or command to type.",
        },
        submit: {
          type: "boolean",
          description: "Append Enter. Defaults to true.",
        },
      },
      required: ["data"],
    },
  },
];

async function api(path, init) {
  const response = await fetch(`${API}${path}`, init);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Phone API ${response.status}`);
  return body;
}

async function openPage(url, reveal) {
  const body = await api("/api/browser", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, reveal }),
  });
  return typeof body.url === "string" ? body.url : url;
}

function formatTerminals(terminals, withOutput) {
  if (!Array.isArray(terminals) || terminals.length === 0) {
    return "No Cursor Mobile Terminal tabs are open. ACP terminal/create will open an agent tab the user can see.";
  }
  return terminals
    .map((item) => {
      const state = item.running ? "running" : "exited";
      const command = item.command ? ` cmd=${item.command}` : "";
      const head = `${item.kind} \t ${item.title} \t ${state} \t id=${item.id}${command}`;
      if (!withOutput) return head;
      const output = String(item.output || "").trimEnd() || "(empty)";
      return `${head}\n${output}`;
    })
    .join("\n\n");
}

async function handle(line) {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  if (message.id == null) return;
  if (message.method === "initialize") {
    result(message.id, {
      protocolVersion: "2024-11-05",
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "cursor-mobile", version: "1.2.0" },
    });
    return;
  }
  if (message.method === "tools/list") {
    result(message.id, { tools });
    return;
  }
  if (message.method === "ping") {
    result(message.id, {});
    return;
  }
  if (message.method === "tools/call") {
    const name = message.params && message.params.name;
    const args = (message.params && message.params.arguments) || {};
    try {
      if (name === "open_page") {
        const url = await openPage(String(args.url || ""), args.reveal !== false);
        result(message.id, {
          content: [{ type: "text", text: `Opened ${url} in the phone browser.` }],
        });
        return;
      }
      if (name === "list_terminals") {
        const body = await api("/api/pty?list=1");
        result(message.id, {
          content: [{ type: "text", text: formatTerminals(body.terminals, false) }],
        });
        return;
      }
      if (name === "read_terminal") {
        const id = typeof args.id === "string" ? args.id.trim() : "";
        const query = id ? `/api/pty?output=1&id=${encodeURIComponent(id)}` : "/api/pty?output=1";
        const body = await api(query);
        result(message.id, {
          content: [{ type: "text", text: formatTerminals(body.terminals, true) }],
        });
        return;
      }
      if (name === "send_terminal") {
        const data = String(args.data || "");
        if (!data) {
          result(message.id, { content: [{ type: "text", text: "data is required" }], isError: true });
          return;
        }
        const body = await api("/api/pty", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "send",
            id: typeof args.id === "string" && args.id.trim() ? args.id.trim() : undefined,
            data,
            submit: args.submit !== false,
          }),
        });
        result(message.id, {
          content: [
            {
              type: "text",
              text: `Typed into Cursor Mobile terminal id=${body.id || args.id || "user"}.`,
            },
          ],
        });
        return;
      }
      result(message.id, { content: [{ type: "text", text: "Unknown tool" }], isError: true });
    } catch (error) {
      const text = error instanceof Error ? error.message : "Phone tool failed";
      result(message.id, { content: [{ type: "text", text }], isError: true });
    }
    return;
  }
  result(message.id, {});
}

function take() {
  while (buffer.length > 0) {
    if (buffer.startsWith("Content-Length")) {
      framed = true;
      const sep = buffer.indexOf("\r\n\r\n");
      if (sep < 0) return;
      const length = Number((buffer.slice(0, sep).match(/Content-Length:\s*(\d+)/i) || [])[1]);
      if (!Number.isFinite(length)) {
        buffer = buffer.slice(sep + 4);
        continue;
      }
      const start = sep + 4;
      if (Buffer.byteLength(buffer.slice(start)) < length) return;
      const body = Buffer.from(buffer.slice(start)).subarray(0, length).toString("utf8");
      buffer = Buffer.from(buffer.slice(start)).subarray(length).toString("utf8");
      void handle(body);
      continue;
    }
    const newline = buffer.indexOf("\n");
    if (newline < 0) return;
    const line = buffer.slice(0, newline).trim();
    buffer = buffer.slice(newline + 1);
    if (line) void handle(line);
  }
}

process.stdin.on("data", (chunk) => {
  buffer += chunk.toString("utf8");
  take();
});
