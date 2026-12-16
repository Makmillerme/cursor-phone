# `start cursor` launchers (2026-12-08, updated 2026-12-10)

## Installed
- Ubuntu: `~/.local/bin/start` → `/root/cursormobile/bin/start` (symlink; do not replace with file copy)
- Also: start-cursor/serena/sequential/help/stop/promote* → bin/*
- Termux `$PREFIX/bin`: regular files `start`, …; INNER=`/root/.local/bin/start`
- State: `/root/.cursor-mobile`; app: `/root/cursormobile`
- Env: `CURSOR_MOBILE_*`, `CURSOR_AGENT_BIN`

## Commands
- `start cursor` — Next :3000 + open
- `start cursor stop|status|tui|web|dev|promote`
- **tui**: `exec "$AGENT"` — Cursor CLI interactive. Never pass `-c` (that is `--cloud` on Cursor; Grok used `-c` for chat).
- Agent: `/root/.local/bin/agent` → cursor-agent versions dir

## Related
- fix-start-cursor-tui-no-cloud-flag-2026-12-10
