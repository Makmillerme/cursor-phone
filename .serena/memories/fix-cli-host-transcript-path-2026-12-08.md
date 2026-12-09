# Fix: GUI showed user prompts but not Cursor CLI replies (2026-12-08)

## Cause
`web/lib/host-transcript.ts` and `web/lib/threads.ts` used `HOST = ~/.cursor/chats` (IDE hash/chat layout). Grok/agent CLI stores uuid sessions at `~/.grok/agent-host/sessions/<id>/session.sqlite`. `readHostMessages` always missed the DB → `attachMessages` fell back to user prompts only.

`active_sessions.json` was also looked up under `~/.cursor/` instead of `~/.grok/`.

## Fix
- `runtime-config.ts`: `agentHostSessionsDir()`, `grokActiveSessionsFile()`
- `host-transcript.ts`, `threads.ts`, `agent-session.ts`: use those paths
- Stopped Mobile during fix; rebuild + restart for verify

## Verify
`GET /api/threads?id=<cli-session>` should include assistant role messages from session.sqlite (e.g. af012be9 / 7ae9467e).
