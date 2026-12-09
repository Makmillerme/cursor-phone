# FAB flat dark + visit position (2026-12-09)

## User
After grey 3D promote: position still resets on file-tab switch; 3D look too weird → want normal dark.

## Causes
1. Position lived only in React state; `setFab(null)` on EditorScreen mount wiped it after remount; render-time `clamp(pos)` + ResizeObserver could shove coords when CM remount collapsed the pane briefly.
2. Convex gradient/inset shadow looked too 3D.

## Fix
- `web/lib/editor-session.ts`: module `visitFabPos` + `getEditorFabPos` / `setEditorFabPos` (survives remounts for the JS visit).
- `editor-screen.tsx`: init fab from getEditorFabPos; session load restores it (no null wipe); onPosition writes module + state.
- `editor-fab.tsx`: flat `#3f3f46` + thin border + light shadow; no gradient/inset; **no ResizeObserver**; **no clamp on render**; clamp bails if pane too small.

HOST needs `/promote`.
