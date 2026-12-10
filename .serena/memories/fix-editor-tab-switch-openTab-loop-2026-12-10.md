# Fix: editor tab switch bounced to FileSheet/chat path (2026-12-10)

## Why
`persist` depended on `[active, paths, workspace]` → `openTab` identity changed on every tab click → effect `[path, openRev, sessionReady, openTab]` re-ran → `openTab(path, true)` forced `active` back to phone-shell `editorPath` (last open from manager/chat).

## Fix (`editor-screen.tsx`)
- `persist` / refs for workspace/paths/active; `useCallback(..., [])`.
- `openTab` stays stable; effect only on external `path`/`openRev`.

Related incomplete note in `mem:impl-tabs-kb-browser-shell-chat-2026-12-09` (activeRef alone was not enough). HOST `/promote`.
