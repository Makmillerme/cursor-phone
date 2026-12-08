# Terminal Cyrillic garble + typing (investigation 2026-12-08)

## Environment evidence
- System locale: uk-UA. ACP=windows-1251 (1251). Interactive shell often chcp 65001 but ANSI default is CP1251.
- No PS profile / oh-my-posh found for Makmiller. PS 5.1 available; shell-resolve prefers pwsh if present else powershell -NoLogo (profiles enabled).
- Observed prompt example: `PSкаотаттуцст\myprog\testcursorclimobile>` — length of garbled span (11) matches ` D:\Project` exactly; trailing `\myprog\...` stays ASCII. Pure single-byte CP mismatch cannot turn ASCII into Cyrillic; need live byte capture to confirm ConPTY/UTF-8 vs OCR/wrap. Still a real UTF-8 gap in spawn.

## Code gaps
- `web/lib/pty-hub.ts` `openPty` / `openAgentPty`: env only TERM/COLORTERM (+ CURSOR_PHONE_SHELL). No chcp 65001, no PowerShell OutputEncoding/InputEncoding, no PYTHONIOENCODING/LANG.
- node-pty Windows sockets forced utf8; `encoding` option unsupported on Windows.
- UI `add()` opens with cols:40 (`terminal-screen.tsx`) before FitAddon resize (debounced 280ms) — long paths wrap/redraw on phone width.
- `web/pty-host.py` is Unix forkpty legacy; Windows path is node-pty direct.

## Typing
- `TermPane` `readOnly={tab.kind==="agent"}` → disableStdin + no onData. Agent shell (`term:null` mirror) is kind agent, ordered first in tabs.
- Focus only when `active` flips; `.xterm-helper-textarea { pointer-events:none }` in globals.css; `touch-action:pan-y` on xterm.
- onData → fire-and-forget POST `/api/pty` input (no local echo); failures invisible. UA IME/layout likely contributes to "cannot type Latin".

## Fix plan (not applied)
1. Windows spawn bootstrap: force UTF-8 (chcp 65001 via cmd wrapper or PS -NoLogo -Command encoding set + interactive; set `[Console]::InputEncoding/OutputEncoding`, `$OutputEncoding`, env `PYTHONIOENCODING=utf-8`).
2. Open PTY with fitted cols/rows (not hardcoded 40) or resize immediately before first prompt paint.
3. UX: badge/disable input on agent tabs; auto-focus user tab; click host → term.focus(); consider IME-friendly focus path.
4. Optional debug: log hex of first PTY chunk when non-ASCII detected.