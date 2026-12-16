# CLI update via Cursor Mobile — user: все злетіло (2026-12-10 ~18:52)

## Observed
- agent binary: 2026.12.10-878bda3 (symlink ~/.local/bin/agent); old 2026.12.04-3564be9 still present
- auth OK: gerukmaks444@gmail.com
- Process: `start cursor tui` → agent index.js + worker + MCP (serena, sequential via OLD node path, github, filesystem, browser-mcp)
- Mobile HOST http://127.0.0.1:3000 → DOWN (curl 000); cursor-mobile MCP list_terminals → fetch failed
- /root/Project/cursormobile empty — bind mount missing (same failure mode as diagnose-chats-gone-server-down)
- cli-config.json mtime ~18:53; permissions.allow only Shell(ls|which|node|npm -v|python3|uv --version|cursor|find|cat|head); approvalMode allowlist; display.mode zen; model auto/default
- grok-switch-opt-out.json optedOutAt 2026-12-10T18:15:30Z
- MCP sequential still points at 2026.12.04-3564be9/node (works while old version kept)

## Likely user-facing symptoms
1. Mobile GUI empty/unreachable (HOST down + no Project bind)
2. Agent constantly asking approvals (tiny allowlist)
3. If they meant chats: data likely still in Prisma/app.db when HOST back

## Next
Clarify which surface broke (Mobile UI vs TUI permissions vs chats). Do NOT auto-start HOST unless user asks (rule-stop-dev / no auto run).
