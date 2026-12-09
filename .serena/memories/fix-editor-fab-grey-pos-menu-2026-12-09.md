# FAB grey convex + position + menu close (2026-12-09)

After opaque FAB promote worked, user reported:
1. remount/flash when closing tools dropdown
2. FAB position resets when switching editor tabs
3. remove yellow border; grey convex (not orange)

## Fixes in `web/components/editor-fab.tsx`
- **Look:** inline convex grey gradient + inset/drop shadow; `border: none`; no amber ring.
- **Position:** ResizeObserver ignores transient pane collapse (CM `key={active}` remount); do not clamp into tiny box; ignore parent `position=null` once placed; always `onPosition` after drag mode.
- **Menu close:** `DropdownMenuContent onCloseAutoFocus` → `preventDefault()` so focus does not bounce into CodeMirror (Android flash).

HOST needs `/promote`. No auto-promote.
