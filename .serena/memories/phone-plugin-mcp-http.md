Cursor IDE probes `http://localhost:3000/api/plugin/mcp` (Streamable HTTP + RFC 9728 well-known). That is not Next's `/_next/mcp`.

Phone now serves:
- `POST /api/plugin/mcp` — JSON-RPC cursor-phone tools (`open_page`, `list_terminals`, `read_terminal`, `send_terminal`) via `web/lib/phone-mcp.ts` + `web/app/api/plugin/mcp/route.ts`. GET is 405 (POST only). No `export const dynamic` (incompatible with `cacheComponents`).
- `GET /.well-known/oauth-protected-resource` and `.../api/plugin/mcp` — `{ resource }` with no auth servers (local, no OAuth).

stdio MCP remains `web/scripts/browser-mcp.mjs` for the in-app Cursor CLI.

DEP0190: Windows `.cmd` agent is spawned with `spawnScript()` (`cmd.exe /d /s /c`) in `acp-host` and `agent-cli`, not `shell: true`.

Verified 2026-12-08: GET mcp 405, well-known 200, POST initialize + tools/list 200.
