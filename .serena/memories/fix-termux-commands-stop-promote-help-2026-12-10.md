# Termux commands + hardened stop + promote rebuild (2026-12-10)

## Commands (no hyphen for promote/help)
- `start cursor` — start Mobile :3000 + open
- `stop cursor` — full teardown: next :3000/:3001 (incl. PID1 orphans via port), serve :2419, best-effort ACP stdio; wake-unlock; does NOT logout grok
- `promote cursor [sec]` — stop→build→start (Termux uses detach-safe promote-cursor)
- `help cursor` — list commands

## Files
- `bin/start` — hardened stop; `bin/promote`, `bin/help` + termux wrappers in `$PREFIX/bin`

## Verified
- promote rebuild OK; stop brings :3000 down; start → HTTP 200
