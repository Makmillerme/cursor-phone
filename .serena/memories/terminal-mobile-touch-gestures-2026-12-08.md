# Terminal mobile touch gestures (2026-12-08)

## Problem
xterm 6 SelectionService is mouse-only; Viewport uses SmoothScrollableElement (wheel, not touch). TermPane auto-focused on tab activate and every pointerdown so Android soft keyboard stole scroll/select gestures.

## Follow-up (same day)
User: huge text, text does not fit, scroll dead. Causes: fontSize 15 + lineHeight 1.4 too large on phone; scroll used cell height so one giant cell needed hundreds of px; touch `enabled` required `!readOnly` so agent panes could not scroll; flex parent for panes lacked `display:flex`.

## Fix
- `web/lib/term-touch.ts` — capture-phase listeners; scroll at 12px/line (not cell height); long-press select; short tap focus.
- TermPane: fontSize 12, lineHeight 1.2; touch enabled whenever active; double-rAF + 120ms + fonts.ready re-fit.
- Pane parent: `flex flex-col`; CSS xterm/canvas `touch-action: none`, `.xterm` 100% size.
- Keybar **Kb** → focus; i18n `term.keys.keyboard`.

## Files
- `web/lib/term-touch.ts`
- `web/components/terminal-screen.tsx`
- `web/components/terminal-key-bar.tsx`
- `web/app/globals.css`
- `web/lib/i18n.ts`
