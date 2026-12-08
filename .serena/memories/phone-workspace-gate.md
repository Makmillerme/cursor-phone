# Workspace gate (2026-12-07)

## Behavior
- GUI requires an active workspace before Chat/Terminal/Files load.
- Persisted in `CURSOR_PHONE_STATE/active-workspace.json` via `/api/workspace` GET/POST/DELETE.
- `CURSOR_PHONE_WORKSPACE` is only a **picker suggestion**, not auto-enter.
- Browse picker: `/api/workspace/browse` (absolute FS; empty `?path=` = Windows drives).
- File sheet shows real folder `name`, absolute path, copy button, parent back, and at workspace root **Змінити директорію** (clears active workspace → gate).
- Threads/transcripts scoped under `stateDir/workspaces/<encodeURIComponent(cwd)>/`.
- Agent PTY/terminal/files use `requireWorkspace()`.

## Key files
- `web/lib/runtime-config.ts`, `web/lib/workspace.ts`, `web/lib/fs-browse.ts`
- `web/components/workspace-gate.tsx`, `phone-shell.tsx`, `file-sheet.tsx`
- `web/app/api/workspace/route.ts`, `web/app/api/workspace/browse/route.ts`