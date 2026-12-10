import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { isBuiltinMobileMcp, LEGACY_PHONE_MCP_NAME, mobileHomeDir, MOBILE_MCP_NAME } from "@/lib/mobile-env";
import { recordGuiChange } from "@/lib/phone-change-log";
import { phoneApiBase } from "@/lib/phone-pty-context";
import { webDir } from "@/lib/runtime-config";
import { getWorkspaceTarget, workspaceCwd } from "@/lib/workspace-target";

export const PHONE_MCP_NAME = MOBILE_MCP_NAME;
export const MOBILE_MCP_LEGACY = LEGACY_PHONE_MCP_NAME;

export type McpScope = "user" | "project";
export type McpTransport = "stdio" | "http" | "sse";

export type McpServerRow = {
  id: string;
  scope: McpScope;
  enabled: boolean;
  transport: McpTransport;
  detail: string;
  envKeys: number;
  builtin: boolean;
};

type FileShape = {
  rest: Record<string, unknown>;
  servers: Record<string, Record<string, unknown>>;
};

function homeDir() {
  return mobileHomeDir();
}

export function userMcpPath() {
  return path.join(homeDir(), ".cursor", "mcp.json");
}

export function projectMcpPath() {
  const target = getWorkspaceTarget();
  if (!target || target.kind !== "local") return null;
  const cwd = workspaceCwd();
  if (!cwd) return null;
  return path.join(cwd, ".cursor", "mcp.json");
}

function asServerMap(value: unknown) {
  const out: Record<string, Record<string, unknown>> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [name, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!name.trim()) continue;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    out[name] = { ...(raw as Record<string, unknown>) };
  }
  return out;
}

function readMcpFile(file: string): FileShape {
  if (!existsSync(file)) return { rest: {}, servers: {} };
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  } catch {
    throw new Error(`Не вдалося прочитати ${file}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Некоректний ${file}`);
  }
  const { mcpServers, ...rest } = parsed;
  return { rest, servers: asServerMap(mcpServers) };
}

function writeMcpFile(file: string, data: FileShape) {
  mkdirSync(path.dirname(file), { recursive: true });
  const body: Record<string, unknown> = { ...data.rest, mcpServers: data.servers };
  writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`, "utf8");
}

function envKeyCount(raw: Record<string, unknown>) {
  if (!raw.env || typeof raw.env !== "object" || Array.isArray(raw.env)) return 0;
  return Object.keys(raw.env).length;
}

function transportOf(raw: Record<string, unknown>): McpTransport {
  if (raw.type === "sse") return "sse";
  if (typeof raw.url === "string" && raw.url.trim()) return "http";
  return "stdio";
}

function detailOf(raw: Record<string, unknown>) {
  if (typeof raw.url === "string" && raw.url.trim()) return raw.url.trim();
  const command = typeof raw.command === "string" ? raw.command.trim() : "";
  const args = Array.isArray(raw.args) ? raw.args.map(String) : [];
  return [command, ...args].join(" ").trim() || command;
}

function rowsFrom(scope: McpScope, servers: Record<string, Record<string, unknown>>): McpServerRow[] {
  return Object.entries(servers)
    .map(([id, raw]) => ({
      id,
      scope,
      enabled: raw.disabled !== true,
      transport: transportOf(raw),
      detail: detailOf(raw),
      envKeys: envKeyCount(raw),
      builtin: isBuiltinMobileMcp(id) && scope === "user",
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function builtinPhoneServer(): Record<string, unknown> {
  const script = path.join(webDir(), "scripts", "browser-mcp.mjs");
  const api = phoneApiBase();
  return {
    command: process.execPath,
    args: [script],
    env: { CURSOR_MOBILE_API: api, CURSOR_PHONE_API: api },
  };
}

export const builtinMobileServer = builtinPhoneServer;

function isSerenaServer(raw: Record<string, unknown>) {
  const command = String(raw.command ?? "").toLowerCase();
  const args = Array.isArray(raw.args) ? raw.args.map((item) => String(item).toLowerCase()) : [];
  const hay = `${command} ${args.join(" ")}`;
  return hay.includes("serena") && hay.includes("start-mcp-server");
}

function stripSerenaProjectArgs(args: string[]) {
  const out: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const item = args[i];
    if (item === "--project-from-cwd") continue;
    if (item === "--project") {
      i += 1;
      continue;
    }
    if (item.startsWith("--project=")) continue;
    out.push(item);
  }
  return out;
}

/** Bind Serena to the Phone-selected workspace, never the Phone app repo by accident. */
function withSerenaPhoneArgs(raw: Record<string, unknown>) {
  if (!isSerenaServer(raw)) return { raw, changed: false };
  const original = Array.isArray(raw.args) ? raw.args.map((item) => String(item)) : [];
  let args = stripSerenaProjectArgs(original);
  const workspace = workspaceCwd().trim();
  if (workspace) {
    args.push("--project", workspace);
  } else {
    args.push("--project-from-cwd");
  }
  const dashAt = args.findIndex((item) => item === "--open-web-dashboard");
  if (dashAt >= 0) {
    args = args.filter((_, index) => index !== dashAt && index !== dashAt + 1);
  }
  args.push("--open-web-dashboard", "False");
  const enableAt = args.findIndex((item) => item === "--enable-web-dashboard");
  if (enableAt >= 0) {
    args = args.filter((_, index) => index !== enableAt && index !== enableAt + 1);
  }
  args.push("--enable-web-dashboard", "false");
  const changed = JSON.stringify(original) !== JSON.stringify(args);
  return changed ? { raw: { ...raw, args }, changed: true } : { raw, changed: false };
}

function ensureSerenaForPhoneWorkspace(data: { servers: Record<string, Record<string, unknown>> }) {
  let changed = false;
  for (const [name, raw] of Object.entries(data.servers)) {
    const next = withSerenaPhoneArgs(raw);
    if (!next.changed) continue;
    data.servers[name] = next.raw;
    changed = true;
  }
  return changed;
}

export function ensurePhoneMcp() {
  ensureMobileMcp();
}

export function ensureMobileMcp() {
  const file = userMcpPath();
  const data = readMcpFile(file);
  const script = path.join(webDir(), "scripts", "browser-mcp.mjs");
  let changed = false;
  if (existsSync(script)) {
    const next = builtinMobileServer();
    const legacy = data.servers[LEGACY_PHONE_MCP_NAME];
    const mobile = data.servers[MOBILE_MCP_NAME];
    // One browser MCP only — legacy cursor-phone duplicates ~50–60MB and slows ACP MCP lease.
    if (legacy && !mobile) {
      data.servers[MOBILE_MCP_NAME] = { ...next, disabled: legacy.disabled === true };
      changed = true;
    }
    if (data.servers[LEGACY_PHONE_MCP_NAME]) {
      delete data.servers[LEGACY_PHONE_MCP_NAME];
      changed = true;
    }
    const prev = data.servers[MOBILE_MCP_NAME];
    const same =
      prev &&
      prev.command === next.command &&
      JSON.stringify(prev.args ?? []) === JSON.stringify(next.args ?? []) &&
      JSON.stringify(prev.env ?? {}) === JSON.stringify(next.env ?? {}) &&
      prev.disabled !== true;
    if (!same) {
      data.servers[MOBILE_MCP_NAME] = prev?.disabled === true ? { ...next, disabled: true } : next;
      changed = true;
    }
  }
  if (ensureSerenaForPhoneWorkspace(data)) changed = true;
  if (changed) writeMcpFile(file, data);

  const projectFile = projectMcpPath();
  if (projectFile && existsSync(projectFile)) {
    const project = readMcpFile(projectFile);
    if (ensureSerenaForPhoneWorkspace(project)) writeMcpFile(projectFile, project);
  }
}

export function listCursorMcp() {
  ensurePhoneMcp();
  const userFile = userMcpPath();
  const projectFile = projectMcpPath();
  const user = readMcpFile(userFile);
  const project = projectFile && existsSync(projectFile) ? readMcpFile(projectFile) : { rest: {}, servers: {} };
  return {
    userFile,
    projectFile,
    servers: [...rowsFrom("user", user.servers), ...rowsFrom("project", project.servers)],
  };
}

function envToAcp(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  return Object.entries(raw as Record<string, unknown>).map(([name, value]) => ({
    name,
    value: String(value ?? ""),
  }));
}

function headersToAcp(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  return Object.entries(raw as Record<string, unknown>).map(([name, value]) => ({
    name,
    value: String(value ?? ""),
  }));
}

function toAcp(name: string, raw: Record<string, unknown>) {
  if (raw.disabled === true) return null;
  if (typeof raw.url === "string" && raw.url.trim()) {
    const server: Record<string, unknown> = {
      name,
      type: raw.type === "sse" ? "sse" : "http",
      url: raw.url.trim(),
    };
    const headers = headersToAcp(raw.headers);
    if (headers.length) server.headers = headers;
    return server;
  }
  if (typeof raw.command === "string" && raw.command.trim()) {
    return {
      name,
      command: raw.command.trim(),
      args: Array.isArray(raw.args) ? raw.args.map(String) : [],
      env: envToAcp(raw.env),
    };
  }
  return null;
}

/** Enabled MCP servers from Cursor mcp.json, project overriding user on the same name. */
export function acpMcpServers(): Record<string, unknown>[] {
  try {
    if (getWorkspaceTarget()?.kind === "ssh") return [];
  } catch {
    return [];
  }
  ensurePhoneMcp();
  const merged = new Map<string, Record<string, unknown>>();
  const user = readMcpFile(userMcpPath());
  for (const [name, raw] of Object.entries(user.servers)) merged.set(name, raw);
  const projectFile = projectMcpPath();
  if (projectFile && existsSync(projectFile)) {
    for (const [name, raw] of Object.entries(readMcpFile(projectFile).servers)) merged.set(name, raw);
  }
  const out: Record<string, unknown>[] = [];
  for (const [name, raw] of merged) {
    const next = toAcp(name, raw);
    if (next) out.push(next);
  }
  return out;
}

export function toggleCursorMcp(scope: McpScope, id: string, enabled: boolean) {
  const file = scope === "user" ? userMcpPath() : projectMcpPath();
  if (!file) throw new Error("Немає проєктного mcp.json");
  const data = readMcpFile(file);
  if (!data.servers[id]) throw new Error("MCP не знайдено");
  if (enabled) delete data.servers[id].disabled;
  else data.servers[id].disabled = true;
  writeMcpFile(file, data);
  recordGuiChange("mcp", `${id} ${enabled ? "on" : "off"} (${scope})`);
}

export function removeCursorMcp(scope: McpScope, id: string) {
  if (isBuiltinMobileMcp(id) && scope === "user") throw new Error("cursor-mobile не можна видалити");
  const file = scope === "user" ? userMcpPath() : projectMcpPath();
  if (!file) throw new Error("Немає проєктного mcp.json");
  const data = readMcpFile(file);
  if (!data.servers[id]) throw new Error("MCP не знайдено");
  delete data.servers[id];
  writeMcpFile(file, data);
  recordGuiChange("mcp", `removed ${id} (${scope})`);
}

const NAME = /^[A-Za-z0-9._-]+$/;

export function addCursorMcp(input: {
  scope: McpScope;
  id: string;
  transport: "stdio" | "http";
  command?: string;
  args?: string[];
  url?: string;
}) {
  const id = input.id.trim();
  if (!NAME.test(id)) throw new Error("Ім'я: літери, цифри, крапка, _ або -");
  const file = input.scope === "user" ? userMcpPath() : projectMcpPath();
  if (!file) throw new Error("Оберіть локальну робочу папку для проєктного MCP");
  const data = readMcpFile(file);
  if (data.servers[id]) throw new Error("Такий MCP уже є");
  if (input.transport === "http") {
    const url = input.url?.trim() || "";
    if (!/^https?:\/\//i.test(url)) throw new Error("Потрібен http(s) URL");
    data.servers[id] = { url };
  } else {
    const command = input.command?.trim() || "";
    if (!command) throw new Error("Потрібна команда");
    const args = (input.args ?? []).map((item) => String(item).trim()).filter(Boolean);
    data.servers[id] = args.length ? { command, args } : { command };
  }
  writeMcpFile(file, data);
  recordGuiChange("mcp", `added ${id} (${input.scope})`);
}

export function mcpRosterText() {
  try {
    const list = listCursorMcp();
    if (!list.servers.length) {
      return "[Cursor Mobile MCP]\nNo servers in mcp.json.";
    }
    return [
      "[Cursor Mobile MCP — ~/.cursor/mcp.json and project .cursor/mcp.json]",
      ...list.servers.map(
        (row) => `${row.scope}:${row.id} ${row.enabled ? "on" : "off"}${row.builtin ? " (mobile)" : ""}`,
      ),
    ].join("\n");
  } catch {
    return "";
  }
}

const SECRET = "********";

function redactMap(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const out: Record<string, string> = {};
  for (const key of Object.keys(raw as Record<string, unknown>)) out[key] = SECRET;
  return out;
}

function restoreMap(next: unknown, prev: unknown) {
  if (!next || typeof next !== "object" || Array.isArray(next)) return next;
  const prevMap =
    prev && typeof prev === "object" && !Array.isArray(prev) ? (prev as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(next as Record<string, unknown>)) {
    out[key] = value === SECRET && key in prevMap ? prevMap[key] : value;
  }
  return out;
}

function fileFor(scope: McpScope) {
  return scope === "user" ? userMcpPath() : projectMcpPath();
}

export function readMcpJsonText(scope: McpScope) {
  const file = fileFor(scope);
  if (!file) throw new Error("Немає проєктного mcp.json");
  const data = existsSync(file) ? readMcpFile(file) : { rest: {}, servers: {} };
  const servers: Record<string, Record<string, unknown>> = {};
  for (const [id, raw] of Object.entries(data.servers)) {
    servers[id] = {
      ...raw,
      env: redactMap(raw.env),
      headers: redactMap(raw.headers),
    };
    if (!servers[id].env) delete servers[id].env;
    if (!servers[id].headers) delete servers[id].headers;
  }
  return `${JSON.stringify({ ...data.rest, mcpServers: servers }, null, 2)}\n`;
}

export function writeMcpJsonText(scope: McpScope, text: string) {
  const file = fileFor(scope);
  if (!file) throw new Error("Оберіть локальну робочу папку для проєктного MCP");
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error("Некоректний JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Некоректний mcp.json");
  }
  const prev = existsSync(file) ? readMcpFile(file) : { rest: {}, servers: {} };
  const incoming = asServerMap(parsed.mcpServers);
  const servers: Record<string, Record<string, unknown>> = {};
  for (const [id, raw] of Object.entries(incoming)) {
    const old = prev.servers[id];
    const next = { ...raw };
    if ("env" in raw) next.env = restoreMap(raw.env, old?.env);
    if ("headers" in raw) next.headers = restoreMap(raw.headers, old?.headers);
    servers[id] = next;
  }
  if (scope === "user" && !servers[PHONE_MCP_NAME] && prev.servers[PHONE_MCP_NAME]) {
    servers[PHONE_MCP_NAME] = prev.servers[PHONE_MCP_NAME];
  }
  const { mcpServers: _drop, ...rest } = parsed;
  writeMcpFile(file, { rest, servers });
  recordGuiChange("mcp", `${scope} mcp.json saved (${Object.keys(servers).length})`);
}

