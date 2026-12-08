# Terminal hydrate + PTY batch + File tree (2026-12-08)

## Terminal first-paint
- Problem: `TerminalScreen` started with `tabs=[]`, showed empty CTA, then SSE/`ensureAgentShell` filled agent shell → UI jump.
- Fix: `POST /api/pty` action `ensure-shell` (`web/app/api/pty/route.ts`) calls `ensureAgentShell()` + `listPtys()`.
- Client: on mount fetch `ensure-shell`, then SSE watch; `hydrated` gate shows `Spinner` until first list; empty CTA only if `hydrated && ordered.length===0` (`web/components/terminal-screen.tsx`).

## Per-keystroke POST /api/pty
- By design: xterm `onData` → HTTP `action:"input"` (no WebSocket). Each printable key was its own POST.
- Fix: coalesce into `inputBuf`, flush every 24ms; urgent flush for control chars / CR / LF / ESC / ^C / ^D.
- `GET /api/threads` is unrelated chat polling (~12s via `sheet-data`), not typing.

## File sheet VS Code-like explorer
- Shadcn has no light file-tree primitive; `sidebar-11` is a full sidebar block — too heavy for Sheet.
- Used existing `Collapsible` + recursive `DirNode` / `FileRow` in `web/components/file-sheet.tsx`.
- Header: root title (fixed) + FolderPlus + FilePlus + Copy path; path `SheetDescription` is `sr-only`.
- Tree: chevron expand, lazy `loadDir` on expand, indent, rename on hover, create in selected folder (or root).
- Footer: change workspace still present.
