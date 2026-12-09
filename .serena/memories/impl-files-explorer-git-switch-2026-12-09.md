# File explorer: tab switch + folder persist + git decor (2026-12-09)

## 1. Switch files like VS Code
Bug: `EditorScreen` opened via `useEffect([path])`; clicking an already-set `editorPath` after switching tabs did nothing.
Fix: `phone-shell` `editorOpenRev` bumped on every `openWorkspaceFile`; `EditorScreen` effect depends on `openRev`.

## 2. Persist expanded folders
`DirNode` used local `useState(false)` → lost on sheet remount.
Fix: `web/lib/explorer-session.ts` localStorage per workspace; controlled `expandedPaths` in `FileSheet`.

## 3. Git decorations (VS Code colors)
- `GET /api/git/status` → `git status --porcelain=v1 -uall` (local only; SSH empty)
- `web/lib/git-status.ts` + `git-status-types.ts`
- File/folder names: green untracked/added (`#73c991`), yellow modified/renamed (`#e2c08d`), red deleted/conflict (`#f14c4c`); folders bubble child status.
- Refresh when sheet opens + every 2.5s while open + after create/rename.

HOST needs `/promote`.
