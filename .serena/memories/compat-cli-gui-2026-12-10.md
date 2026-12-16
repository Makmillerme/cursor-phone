# Compatibility: Cursor Mobile GUI ↔ CLI 2026.12.10-878bda3 (2026-12-10 ~18:58)

## Verdict
YES — compatible and currently live together.

## Live proof
- `agent` → 2026.12.10-878bda3 (`~/.local/bin/agent` symlink)
- HOST `:3000` HTTP 200; `/api/setup` ready, auth OK
- ACP process: `agent … index.js acp` on new build; worker-server on same version
- `/api/pty?acp=1` streaming sessionUpdates (this chat)

## Architecture
Mobile GUI = ACP client over `agent acp` (JSON-RPC). Same binary family as TUI.

## Known post-update fixes already applied
- `bin/start` tui: drop `-c` (was `--cloud` in Cursor CLI; broke after update) — mem fix-start-cursor-tui-no-cloud-flag
- check-update Grok false positive — mem fix-cli-check-update-grok-false-positive

## Soft risks (not blockers)
- sequential-thinking MCP still launches via OLD node `2026.12.04-3564be9/node` (works while old dir kept)
- empty GUI historically = HOST down / missing Project bind, not CLI incompat (diagnose-chats-gone)
- TUI vs GUI: use `start cursor tui` without `-c`; GUI uses ACP separately
