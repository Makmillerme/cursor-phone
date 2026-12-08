# Serena binds to Phone workspace, not Phone app (2026-12-08)

Cursor Phone is the shell. Selected workspace folder is the coding project.

## Bug
Serena MCP had no `--project` / `--project-from-cwd`. ACP host reused an old process after workspace switch, so Serena stayed on whatever cwd it first started with (often the Phone checkout while developing). Dashboard fallback used `projectRoot()` (= Phone app).

## Fix
- `ensurePhoneMcp` rewrites Serena args to `--project <activeWorkspace>` (or `--project-from-cwd` if none) + `--open-web-dashboard False`.
- ACP `ensureHost` compares `workspaceKey`; mismatch → `killHost` so agent+MCP respawn in the new folder.
- Workspace POST/DELETE → `stopAllSessions` + `killHost` + `closeAllPtys`.
- `/api/browse` + `serena-dashboard.py` require `CURSOR_PHONE_PROJECT` = active workspace; never Phone `projectRoot()`.
- PHONE_RULES: Serena must use selected workspace, not Phone app source.

New thread after workspace change reconnects MCP with the right project.
