# Cursor MCP in Phone Settings

CLI uses the same MCP files as Desktop: `~/.cursor/mcp.json` (user) and `<workspace>/.cursor/mcp.json` (project). Project names override user. Phone Settings → MCP lists, toggles (`disabled`), adds (stdio/http), and deletes those files. API: `GET/POST /api/mcp` (`web/app/api/mcp/route.ts`, `web/lib/cursor-mcp-config.ts`). Response never includes env values — only command/url `detail` and `envKeys` count.

`cursor-phone` is a builtin user server (`ensurePhoneMcp` writes/refreshes command+`CURSOR_PHONE_API` without re-enabling if toggled off). It cannot be deleted.

ACP `session/new` passes `mcpServers: []`. Cursor CLI already loads the mcp.json files (Serena etc. appear even with empty ACP list). Do not also inject the full list or servers duplicate. SSH: Phone does not write remote mcp.json; project add is disabled without a local workspace.

UI: `web/components/settings-mcp.tsx`, tab in `settings-sheet.tsx`. Prefetch while the sheet is open (`active={sheetOpen}`), hidden when another tab is selected. New agent thread picks up enable/disable/add/remove.

GET `/api/mcp` uses `await connection()` + `Cache-Control: no-store` (no `export const dynamic` — incompatible with `cacheComponents`).
