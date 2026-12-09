# Fix: sent message attachments scroll within bubble width

Date: 2026-12-09

## Change
User bubble images/files in `chat-screen.tsx`: `flex-wrap` → horizontal `flex-nowrap` + `overflow-x-auto` + `data-h-scroll` / `touch-pan-x`, constrained by parent `max-w-[88%]` via `w-full max-w-full min-w-0` (not full screen width). Thumbs/badges `shrink-0`.

## Promote
On disk; needs `/promote` or DEV `:3001`.
