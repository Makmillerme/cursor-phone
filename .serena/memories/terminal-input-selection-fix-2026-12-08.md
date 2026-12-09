# Terminal input + selection fix (2026-12-08)

## Bugs
- Soft keyboard: helper textarea was 1x1px at top-left; Android often refused keyboard.
- Selection: synthetic/private selection lacked MouseEvent detail=1; SelectionService only runs single-click when detail===1.

## Fix
- term-touch: long-press synthetic mousedown(detail:1)/mousemove/mouseup for SelectionService; scroll 12px/line; short tap focus.
- focusInput: disableStdin=false + terminal.focus + helper focus(preventScroll).
- CSS helper: fixed bottom, full width, height 24px, font-size 16px, opacity 0.

## Files
- web/lib/term-touch.ts
- web/components/terminal-screen.tsx
- web/app/globals.css
