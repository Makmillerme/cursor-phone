# Shared ACP host + agent shell (verified 2026-12-08 01:02)

Live: Phone Terminal tab `agent shell` shows `$ Write-Host ...` and stdout (`Hello World phone-retest-01:02:51`). MCP `list_terminals` + `read_terminal` now return the same buffer (id `ffa2d063-...`). Previously empty because ACP `onLine` was closed over stale `parseLine` after HMR.

Fix that landed:
- `web/lib/agent-shell-mirror.ts` mirrors ACP Shell/Write-Host into `appendAgentShell`.
- `acp-host` `onLine` → `globalThis.cursorPhoneParseLine`; `parseLine` always `mirrorShell`.
- `ACP_WIRE = 3` respawns `agent acp` so the new listener attaches (`POST /api/session` warm).
- `bindPoolHandlers` always rebinds.
- `GET /api/pty?acp=1` last sessionUpdate summaries.

MCP `send_terminal` still types into a **user** tab; `agent shell` is the CLI mirror (read-only). One ACP process; MCP once on first `session/new`.
