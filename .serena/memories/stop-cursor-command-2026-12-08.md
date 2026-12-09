# `stop cursor` (2026-12-08)

- Ubuntu: `~/.local/bin/stop` → `/root/cursormobile/bin/stop` (delegates to `start cursor stop`)
- Shortcut: `stop-cursor`
- Termux: `$PREFIX/bin/stop` from `stop-termux`, plus `stop-cursor`
- Verified: stops next on :3000 and clears wake path from Termux via wake-unlock
