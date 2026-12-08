# File open flow + image preview gap (2026-12-08)

## Open path
1. `web/components/file-sheet.tsx` — file row click → `openFile(nextPath)` → closes sheet → `onOpenFile(relativePath)`.
2. `web/components/phone-shell.tsx` — `onOpenFile` and `cursor-mobile-open-file` event both: `setEditorPath` + `setSawCode(true)` + `setTab("code")`.
3. `web/components/editor-screen.tsx` — fetches `GET /api/files?edit=1&path=...`.
4. `web/app/api/files/route.ts` — `preview=1` or `edit=1` → `readWorkspaceFile` in `web/lib/workspace.ts` (SSH via `web/lib/remote-fs.ts`).

## Images
- No image preview UI. PNG/JPEG etc. hit null-byte binary check → `{ binary: true }` → editor shows `editor.binary` message.
- API returns JSON text/binary flags only; no image bytes/base64 endpoint for workspace files.
- `preview=1` exists but unused by UI; same JSON reader as edit (different size/truncation).

## Typography / truncation
- `font-mono` + `truncate` on: SheetTitle, SheetDescription (absolute path), list filenames, NameForm input, EditorScreen filename bar.
- No wrap for long Cyrillic names in file sheet/editor; single-line ellipsis only.

## Recommendation
- Branch open by extension (png/jpg/jpeg/webp/gif/svg): Dialog (or Sheet) image preview instead of CodeMirror.
- Add raw/base64 serve (e.g. `?raw=1` or data URL from API) for local+SSH.
- Prefer Dialog for fullscreen preview; keep Sheet for browse.
- Titles/paths: keep mono for paths; consider `break-all` / `wrap-anywhere` or `title` tooltip for Cyrillic filenames instead of pure truncate.