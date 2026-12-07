let buffer = "";
let framed = false;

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
      "Open a page in the user's phone browser tab. Use when they ask to open, show, visit, or search a site, and when a local server you started should be viewed. Pass an absolute http(s) URL or a host such as localhost:3000.",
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
];

async function openPage(url, reveal) {
  const response = await fetch("http://127.0.0.1:3000/api/browser", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, reveal }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "The phone browser did not open the page");
  return typeof body.url === "string" ? body.url : url;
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
      serverInfo: { name: "phone-browser", version: "1.0.0" },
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
    if (name !== "open_page") {
      result(message.id, { content: [{ type: "text", text: "Unknown tool" }], isError: true });
      return;
    }
    try {
      const url = await openPage(String(args.url || ""), args.reveal !== false);
      result(message.id, {
        content: [{ type: "text", text: `Opened ${url} in the phone browser.` }],
      });
    } catch (error) {
      const text = error instanceof Error ? error.message : "The phone browser did not open the page";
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
