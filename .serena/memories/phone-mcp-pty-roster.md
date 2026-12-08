# Live Phone PTY roster + MCP (2026-12-08)

The in-app agent now sees Cursor Phone node-pty tabs, not Cursor Desktop `~/.cursor/projects/*/terminals`.

## How
- Every `session/prompt` is prefixed with `phoneTerminalContext()` from `web/lib/phone-pty-context.ts` (`listPtys()`: kind, title, running, id, command).
- Local `session/new` registers stdio MCP `cursor-phone`: `process.execPath web/scripts/browser-mcp.mjs` with `CURSOR_PHONE_API` (PORT or 3000). Tools: `open_page`, `list_terminals`, `read_terminal` → `GET /api/pty?list=1` and `?output=1` (`ptySnapshots`).
- SSH workspaces skip MCP (agent is remote); prompt prefix still works because it is built in Next.js.
- `_meta.rules` is `PHONE_RULES`: do not search IDE terminal files; use ACP `terminal/create` and MCP list/read.

## Needed from the user
Existing ACP sessions do not pick up mcpServers until a **new thread**. The live tab list is injected on the next message of any thread.
