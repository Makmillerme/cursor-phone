# Fix: photo carousel shifted / no h-scroll (2026-12-09)

## Bug
User-bubble photo row looked cut off on the left and would not pan — thumbs packed to the right.

## Cause
`justify-end` on a `flex` + `overflow-x-auto` row: overflow extends leftward; `scrollLeft=0` shows the end of the strip, start is clipped, gesture feels broken.

## Fix
In `web/components/chat-screen.tsx` image + files strips:
- drop `justify-end`
- use `ml-auto w-max max-w-full` so short rows hug the bubble (right), long rows fill and scroll from the start
- keep `data-h-scroll`, `touch-pan-x`, fixed `h-28 w-[5.25rem]` thumbs

HOST needs `/promote`.
