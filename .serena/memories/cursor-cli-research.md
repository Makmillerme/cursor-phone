# Cursor CLI research (2026-12-08)

Sources: cursor.com changelog Jan 8/16 2026; Arantic Cursor CLI reference; ACP docs (anyweb/cursor).

## Product shape
- Binary: `agent` (alias `cursor-agent`). Same agent as editor: rules, AGENTS.md, mcp.json, hooks, skills, subagents.
- Surfaces: interactive TUI, headless `-p/--print`, ACP `agent acp` (JSON-RPC stdio).

## Subcommands (high value)
login/logout/status/about/models/ls/resume/create-chat/generate-rule/mcp/sandbox/worker/acp/update/shell-integration.
MCP: list, list-tools, login, enable, disable.
Sandbox: enable/disable/reset/run.

## Session features
Modes: agent / plan / ask (+ debug in TUI). Shift+Tab. Slash: /plan /ask /debug /rules /commands /mcp /model /usage /about /resume /summarize /setup-terminal /update.
Cloud handoff: prepend `&` → cursor.com/agents.
@ file attach. Worktrees `--worktree`. Permissions/force/yolo/sandbox. Word-level diffs. Hooks on session start/end/prompt/stop.

## ACP extensions (must for Mobile parity)
Blocking: `cursor/ask_question`, `cursor/create_plan`.
Notify: `cursor/update_todos`, `cursor/task`, `cursor/generate_image`.
Permissions: allow-once / allow-always / reject-once.
MCP: project+user mcp.json only (no team dashboard MCP in ACP).

## Identity goal (user)
Stop framing Mobile as "GUI over CLI". Brand Cursor Mobile. clientInfo + rules should present one product. Port missing CLI surfaces into Mobile UI.

## Gaps vs our app (priority)
1. ACP ask_question / create_plan UI
2. Todos / subagent task panels
3. Rules + Commands editors (/rules /commands)
4. MCP login OAuth in-app + /mcp list parity
5. Usage/about
6. Cloud handoff &
7. Diff review / word-level diffs
8. Worktrees + sandbox settings
9. Permissions.json / approval UX
10. Rename branding Phone→Mobile
