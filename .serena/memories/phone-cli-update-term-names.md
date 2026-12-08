# CLI update + terminal tab names (2026-12-07)

## Terminal titles
node-pty `term.process` on Windows was returning PTY name `xterm-256color` (the `name:` option), not powershell. `pty-hub` now maps process names through `prettyProcess`, ignores TERM-like names, falls back to `resolveShell()` (powershell/bash) or `ssh` / `cursor` for agent PTYs. UI tab shows that title, not "Термінал N".

## CLI update failure
Installer `Remove-Item` failed because ACP `node.exe` + native `.node` under `%LOCALAPPDATA%\cursor-agent\versions\...` were locked. `agent update` was spawned without `shell:true` for `.cmd`, so it threw and fell back to full reinstall of the SAME version.

## Fix
- Setup CLI card: default button "Перевірити наявність оновлень" (POST /api/setup action check-update). Compares `agent --version` with version in https://cursor.com/install?win32=true. Only then "Оновити CLI".
- During check/install/update the button row is replaced by shadcn Progress (white indicator on the CLI card). Installer log is not dumped into the wizard.
- Before update: `stopAllSessions()` (taskkill /T on Windows), `closeAllPtys()`, `killCursorAgentProcesses()` (Win32_Process under cursor-agent).
- `streamProcess` uses shell for .cmd. `tryAgentUpdate` runs `agent update` first; installer only if update failed AND a newer build exists.
- Progress component added via shadcn CLI (`components/ui/progress.tsx`).