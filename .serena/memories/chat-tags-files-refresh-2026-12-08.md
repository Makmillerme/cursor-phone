# Chat tags + Files refresh (2026-12-08)

## Chat inline tags
- `web/lib/chat-rich-text.tsx`: backtick inserts → blue Badge (`sky`); `/command` (backtick or bare single segment) → amber Badge.
- `ChatInlineText` used in user bubbles (`chat-screen.tsx`); assistant still uses `ChatRichText`.

## Files sheet lag root cause
- Server `listDirectory` had stale-while-revalidate (local TTL 12s): returned old hit while refresh ran → client poll never saw new files from Cursor/disk.
- Fix: await fresh on miss/expiry; `?fresh=1` / `{ force: true }` bumps epoch and bypasses cache; no stale return.
- Client `loadDir(force)` sends `fresh=1` + `cache: no-store`; `refreshCachedDirs()` refreshes all cached dirs.
- FileSheet: poll every 1.5s via `refreshCachedDirs` while open; DirNode expand uses `loadDir(path, true)`.
- `writeWorkspaceFile` also `invalidateDirCache()`.
