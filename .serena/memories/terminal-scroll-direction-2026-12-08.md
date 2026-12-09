# Terminal scroll direction

Touch scroll uses natural direction: finger up → content up (newer lines) via `term.scrollLines(-lines)` where `lines` comes from finger deltaY / 12px. Fixed 2026-12-08 in `web/lib/term-touch.ts`.
