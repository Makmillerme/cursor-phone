import { appendAgentShell } from "@/lib/pty-hub";

type Json = Record<string, unknown>;

type ShellMirror = {
  ids: Set<string>;
  started: Set<string>;
  lastOut: Map<string, string>;
};

type MirrorGlobal = {
  cursorPhoneMirrorShell?: (update: Json) => void;
  cursorPhoneShellMirror?: ShellMirror;
};

const root = globalThis as unknown as MirrorGlobal;

function pickStr(value: unknown) {
  return typeof value === "string" && value.trim() ? value : "";
}

export function normalizeUpdate(update: Json): Json {
  const nested = update.toolCall;
  if (!nested || typeof nested !== "object" || Array.isArray(nested)) return update;
  const inner = nested as Json;
  return {
    ...inner,
    ...update,
    title: pickStr(update.title) || pickStr(inner.title),
    kind: pickStr(update.kind) || pickStr(inner.kind),
    name: pickStr(update.name) || pickStr(inner.name),
    status: pickStr(update.status) || pickStr(inner.status),
    content: update.content ?? inner.content,
    rawInput: update.rawInput ?? inner.rawInput,
    rawOutput: update.rawOutput ?? inner.rawOutput,
    toolCallId: pickStr(update.toolCallId) || pickStr(inner.toolCallId) || pickStr(inner.id),
  };
}

function textBlob(value: unknown, depth = 0): string {
  if (depth > 8) return "";
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return "";
  if (Array.isArray(value)) {
    return value.map((item) => textBlob(item, depth + 1)).filter(Boolean).join("\n");
  }
  const row = value as Record<string, unknown>;
  const chunks: string[] = [];
  for (const key of ["text", "output", "stdout", "stderr", "data", "command"]) {
    if (typeof row[key] === "string" && row[key]) chunks.push(row[key] as string);
  }
  if (row.content != null) {
    const inner = textBlob(row.content, depth + 1);
    if (inner) chunks.push(inner);
  }
  if (row.rawOutput != null) {
    const inner = textBlob(row.rawOutput, depth + 1);
    if (inner) chunks.push(inner);
  }
  return chunks.join("\n");
}

function commandFrom(update: Json, allowTitle = false) {
  const input = update.rawInput;
  if (typeof input === "string" && input.trim()) return input.trim();
  if (input && typeof input === "object" && !Array.isArray(input)) {
    const row = input as Record<string, unknown>;
    for (const key of ["command", "cmd", "script", "code"]) {
      if (typeof row[key] === "string" && row[key].trim()) return row[key].trim();
    }
  }
  if (allowTitle && typeof update.title === "string" && update.title.trim()) return update.title.trim();
  return "";
}

function shellMirror(): ShellMirror {
  if (!root.cursorPhoneShellMirror) {
    root.cursorPhoneShellMirror = { ids: new Set(), started: new Set(), lastOut: new Map() };
  }
  return root.cursorPhoneShellMirror;
}

function isShellTool(update: Json, id: string) {
  const slot = shellMirror();
  if (id && slot.ids.has(id)) return true;
  const kind = typeof update.kind === "string" ? update.kind : "";
  const title = typeof update.title === "string" ? update.title : "";
  const name = typeof update.name === "string" ? update.name : "";
  if (/^(read|search|edit|delete|fetch|think)$/i.test(kind)) return false;
  if (/list_terminals|read_terminal|send_terminal|open_page|serena|sequential-thinking/i.test(`${name} ${title}`)) {
    return false;
  }
  const inputCmd = commandFrom(update);
  const hit =
    /^execute$/i.test(kind) ||
    /^(shell|bash|powershell|pwsh|terminal|command)$/i.test(name) ||
    /write-host|powershell|pwsh/i.test(`${title} ${inputCmd}`) ||
    /(?:^|\s)echo(?:\s|$)/i.test(`${title} ${inputCmd}`) ||
    Boolean(inputCmd);
  if (hit && id) slot.ids.add(id);
  return hit;
}

function writeShell(text: string) {
  if (!text) return;
  const body = text.replace(/\r?\n/g, "\r\n");
  appendAgentShell(body.endsWith("\r\n") ? body : `${body}\r\n`);
}

export function mirrorShell(raw: Json) {
  const update = normalizeUpdate(raw);
  const type = typeof update.sessionUpdate === "string" ? update.sessionUpdate : "";
  if (type === "terminal_output_chunk" || type === "terminal_output") {
    const data =
      (typeof update.data === "string" && update.data) ||
      (typeof update.output === "string" && update.output) ||
      textBlob(update.content);
    if (!data) return;
    if (type === "terminal_output_chunk" && !/[\r\n]/.test(data) && /^[A-Za-z0-9+/=]+$/.test(data)) {
      try {
        appendAgentShell(Buffer.from(data, "base64").toString("utf8"));
        return;
      } catch {
        /* plain text */
      }
    }
    appendAgentShell(data.endsWith("\n") ? data.replace(/\n/g, "\r\n") : `${data.replace(/\n/g, "\r\n")}\r\n`);
    return;
  }
  if (
    type !== "tool_call" &&
    type !== "tool_call_update" &&
    type !== "tool_call_content_chunk" &&
    type !== "tool_call_content"
  ) {
    return;
  }
  const id = typeof update.toolCallId === "string" ? update.toolCallId : "";
  if (!isShellTool(update, id)) return;
  const slot = shellMirror();
  const startKey = id || type;
  if (!slot.started.has(startKey)) {
    const cmd = commandFrom(update, true);
    if (cmd) {
      slot.started.add(startKey);
      appendAgentShell(`$ ${cmd.replace(/\r?\n/g, " ")}\r\n`);
    }
  }
  const out = textBlob(update.content) || textBlob(update.rawOutput);
  if (!out) return;
  const prev = id ? slot.lastOut.get(id) ?? "" : "";
  if (out === prev) return;
  const delta = prev && out.startsWith(prev) ? out.slice(prev.length) : out;
  if (id) slot.lastOut.set(id, out);
  const status = typeof update.status === "string" ? update.status : "";
  const shouldWrite =
    type === "tool_call_content_chunk" ||
    type === "tool_call_content" ||
    status === "completed" ||
    status === "failed" ||
    status === "cancelled" ||
    delta !== out ||
    !status;
  if (shouldWrite) writeShell(delta);
}

root.cursorPhoneMirrorShell = mirrorShell;
