# Fix: chat scroll over user photo strip (2026-12-09)

## Bug
Dragging vertically on the photo/file strip above a user bubble did not scroll the chat — only horizontal pan / blocked gestures.

## Cause
`onTouchStart`/`onTouchMove` `stopPropagation()` plus `touch-action: pan-x` / `touch-pan-x` on the strip.

## Fix
In `web/components/chat-screen.tsx` (edit placeholder + normal images + files strips):
- remove stopPropagation handlers
- `touchAction: "pan-x pan-y"` so vertical pans reach `data-chat-scroll` while h-overflow still pans
- tap-to-preview on thumbs unchanged

HOST needs `/promote`.
