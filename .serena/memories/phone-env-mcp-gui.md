# Cursor Phone = GUI environment for Cursor CLI

Phone is a shell over Cursor CLI, not a repo CLI should develop. Session cwd is the user workspace. `PHONE_RULES` + `phoneEnvBlock()` in `web/lib/phone-pty-context.ts` tell the agent this. Only treat Phone as the project when cwd equals the Phone app root.

## Prompt extras
Every agent prompt gets: environment block, live PTY snapshots, MCP roster (`mcpRosterText()`), GUI change journal (`guiChangeContext()`).
ACP `session/new` still passes `mcpServers: []`; Cursor CLI loads `~/.cursor/mcp.json` and project `.cursor/mcp.json`. `ensurePhoneMcp()` keeps builtin `cursor-phone`.

## GUI change log
`web/lib/phone-change-log.ts` → `~/.cursor-phone/gui-changes.json` (ring 40). `recordGuiChange` on MCP add/toggle/remove/json, files, settings, workspace, GitHub.

## Settings MCP (phone layout)
`web/components/settings-mcp.tsx` + `/api/mcp`:
- List from user+project mcp.json; Switch enable/disable (`disabled: true`); trash delete (not builtin); + form (name, user/project, stdio/http, command/url, save).
- `mcp.json` editor: GET `?raw=1&scope=`; env/headers redacted as `********` and restored on save.
- Do not dump mcp.json secrets.
- Layout: tabs wrap (short labels План/Вигляд/GitHub). Settings body is `overflow-x-hidden overflow-y-auto` (not Radix ScrollArea — its viewport `overflow:scroll` let clicks pan rows so switches sat at x=1852). Rows: name+Switch+trash on first line, truncated detail under. Root `w-full max-w-full min-w-0 overflow-x-hidden`.

New thread reconnects MCP after json edits.
