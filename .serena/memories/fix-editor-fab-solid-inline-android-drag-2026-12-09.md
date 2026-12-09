# FAB solid + Android drag (2026-12-09)

## Symptom after prior promote
HOST still showed translucent wrench FAB; hold/drag did not behave.
Build verified `bg-amber-600` in CSS (#dd7400) + chunks, but UI stayed see-through.

## Root causes addressed
1. **Visual:** shadcn `Button variant="ghost"` + Tailwind `bg-amber-600` still lost on device. Fix: native `<button>` with **inline** `backgroundColor: #dd7400`, `opacity: 1`, border `#fbbf24` — no Tailwind bg, no ghost.
2. **Gesture:** `preventDefault()` on `pointerdown` breaks Android WebView pointer stream (hold/drag dead). Fix: no preventDefault on pointerdown; gate Radix via `onOpenChange` + `suppressOpen` / `drag.current`; short tap → `setOpen(true)`; hold≥280ms or move≥10px → drag, menu stays closed.

## File
- `web/components/editor-fab.tsx`

HOST needs explicit `/promote` (or promote-cursor). Do not auto-promote.
