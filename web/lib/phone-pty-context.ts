import path from "node:path";

import { projectRoot } from "@/lib/runtime-config";
import { ptySnapshots } from "@/lib/pty-hub";
import { getWorkspaceTarget, targetLabel, workspaceCwd } from "@/lib/workspace-target";

export function phoneApiBase() {
  const override =
    process.env.CURSOR_MOBILE_API?.trim() || process.env.CURSOR_PHONE_API?.trim();
  if (override) return override.replace(/\/+$/, "");
  const port = process.env.PORT?.trim() || "3000";
  return `http://127.0.0.1:${port}`;
}

export const PHONE_RULES =
  "You are Cursor (CLI agent) on Cursor Mobile. Cursor Mobile is the same Cursor CLI surface on a phone — not a separate GUI product over CLI. The session cwd is the user's workspace \u2014 that is the project you work in. Cursor Mobile (chat, terminals, browser, files, MCP settings) is the environment, not a repository to develop unless cwd is that app. Do not search or edit Cursor Mobile source to change the app. Serena and other coding MCP tools must use the selected workspace folder, never the Cursor Mobile app checkout. Each user message includes live terminal snapshots, the MCP roster from mcp.json, and a log of GUI changes the user made by hand; treat those as facts. MCP add/remove/toggle writes ~/.cursor/mcp.json and project .cursor/mcp.json. A new agent thread reconnects MCP servers. The user's Terminal tab is this app's live node-pty. Never search ~/.cursor/projects or Cursor Desktop terminals. To run a command the user should see, call MCP cursor-mobile send_terminal (legacy cursor-phone also works). list_terminals/read_terminal refresh the same tabs. The tab titled agent shell is a read-only CLI mirror. Use ACP terminal/create only for a new long-running process tab. Use open_page for the Mobile browser, including MCP web UIs.";

export const MOBILE_RULES = PHONE_RULES;

export function phoneEnvBlock() {
  const cwd = workspaceCwd();
  const target = getWorkspaceTarget();
  const mobile = projectRoot();
  const same = Boolean(cwd && path.resolve(cwd) === path.resolve(mobile));
  const label = target ? targetLabel(target) : "(none)";
  return [
    "[Cursor Mobile environment]",
    `workspace: ${cwd || label}`,
    same
      ? "The workspace is the Cursor Mobile app itself."
      : "Cursor Mobile is Cursor (CLI agent surface). Work in the workspace above. Do not treat the Mobile app sources as the project unless cwd is that app.",
  ].join("\n");
}

function stripAnsi(text: string) {
  return text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").replace(/\r/g, "");
}

export function phoneTerminalContext() {
  const tabs = ptySnapshots();
  if (tabs.length === 0) {
    return [
      "[Cursor Mobile terminals \u2014 authoritative]",
      "No in-app Terminal tabs are open. If the user asks whether you can see their Terminal tab, say it is empty until they tap + or you call ACP terminal/create.",
      "Do not search the filesystem, ~/.cursor/projects, Desktop terminals, or Serena. Those are a different app.",
    ].join("\n");
  }
  const blocks = tabs.map((tab) => {
    const state = tab.running ? "running" : "exited";
    const command = tab.command ? `\ncommand: ${tab.command}` : "";
    const body = stripAnsi(tab.output).trimEnd() || "(empty)";
    const clipped = body.length > 1600 ? body.slice(-1600) : body;
    return `kind=${tab.kind} title="${tab.title}" ${state} id=${tab.id}${command}\n--- output ---\n${clipped}\n--- end ---`;
  });
  return [
    "[Cursor Mobile terminals \u2014 authoritative live PTY]",
    "YES you have access. This is the user's Cursor Mobile Terminal tab (node-pty), not Cursor Desktop. Answer from the output below. Do not use Serena or ~/.cursor/projects/*/terminals.",
    ...blocks,
  ].join("\n\n");
}

export function phonePromptText(text: string, extraHint?: string) {
  const parts = [phoneEnvBlock(), phoneTerminalContext()];
  if (extraHint) parts.push(extraHint);
  if (text) parts.push(text);
  return parts.join("\n\n");
}
