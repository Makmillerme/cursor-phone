# Phone thread creation cost

`POST /api/session` with `mode: new` calls `createThread` in `web/lib/grok-session.ts`. That cold-starts `grok agent --always-approve --no-leader stdio`, then waits for ACP `initialize` and `session/new` before the id returns. The New thread button in `web/components/thread-sheet.tsx` stays disabled until that response.

Measured 2026-12-07 on daemon logs `daemon-27456` and `daemon-28823`:
- sign-in about 6.5s, of which `mcp_lease` is about 5.5s (`privacy_lookup` about 1s)
- every start logs `privacy mode unavailable, retrying: deadline_exceeded` before sign-in finishes
- the Serena process appears about 28s after the grok process; the session id is written in the same second MCP loading starts

`sessionParams()` passes `mcpServers: []`, but the host still loads Serena and sequential-thinking three times: `project-0-root-*` (cwd `/root` plus `/root/.cursor/mcp.json`), `user-*` (same Cursor file), and `inline:*` (`/root/.grok/config.toml`).

Opening an existing thread only updates client state. The agent process starts on the next send via `acquire`.
