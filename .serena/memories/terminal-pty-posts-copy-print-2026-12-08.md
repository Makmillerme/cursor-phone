# Terminal FAQ + copy (2026-12-08)

## Per-keystroke POST /api/pty
Expected: xterm `onData` → buffered POST `action:input` (now ~64ms). Slow typing = 1 POST/char. Same route also used for `resize` — looks identical in Next logs. Not a leak.

## `print hello world` → Unable to initialize device PRN
Windows `print` is PRINT.EXE (printer/PRN), not console/Python. Use `echo hello world`, `Write-Host "hello world"`, or `python -c "print('hello world')"`.

## Copy was missing
No clipboard UI/handlers before. Added keybar **Copy** / **Paste** (replaced unused Num/ScrLk), `clipboardRef` on TermPane: selection or last ~40 lines; paste → PTY. Ctrl+C with selection copies instead of SIGINT. `rightClickSelectsWord`.

Files: `terminal-screen.tsx`, `terminal-key-bar.tsx`, `i18n.ts`.