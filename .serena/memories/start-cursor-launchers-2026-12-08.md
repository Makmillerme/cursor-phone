# `start cursor` launchers (2026-12-08)

## Installed
- Ubuntu: `~/.local/bin/start` → `/root/cursormobile/bin/start` (+ start-cursor/serena/sequential)
- Termux `$PREFIX/bin`: regular files `start`, `start-cursor`, `start-serena`, `start-sequential` (copied, not symlinks)
- State: `/root/.cursor-mobile` (`web.pid`, `web.log`, `url`)
- App root: `/root/cursormobile`, web: `/root/cursormobile/web`
- Env exported by dispatcher: `CURSOR_MOBILE_ROOT`, `CURSOR_MOBILE_WEB`, `CURSOR_MOBILE_STATE`, `CURSOR_AGENT_BIN`

## Commands
- `start cursor` / `start-cursor` — Next on `http://127.0.0.1:3000`, opens via `termux-open-url` from bare Termux
- `start cursor stop|status|tui|web`
- Agent: `/root/.local/bin/agent` (Grok Build unified)

## Verified
- Production build present (`.next/BUILD_ID`)
- Page responded HTTP 200 on :3000 after setup
