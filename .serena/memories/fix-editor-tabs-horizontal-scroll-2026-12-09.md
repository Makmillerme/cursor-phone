# Editor open-file tabs: horizontal scroll

Date: 2026-12-09

## Symptom
Open-files tab strip in the editor did not pan left/right on Android; file switch via Files panel still worked.

## Cause
1. `phone-shell` `touchmove` preventDefault only treated **vertical** overflow as scrollable (`overflowY` + `scrollHeight`), so horizontal tab strips were blocked.
2. Tabs flex row lacked `min-w-0` / `touch-pan-x`, so content could refuse to shrink into a scrollport.

## Fix
- `web/components/phone-shell.tsx`: `isScrollableTarget` also checks `overflowX` + `scrollWidth`; exempt `[data-editor-tabs]` / `[data-h-scroll]`.
- `web/components/editor-screen.tsx`: tabs strip `data-editor-tabs data-h-scroll`, `min-w-0`, `overflow-x-auto`, `touch-pan-x`, `overscroll-x-contain`.
- Same for terminal tab strip; CSS rules in `globals.css`.

## Promote
On disk; HOST needs `/promote`.
