# Fix editor page scroll + FAB gesture/color/pos (2026-12-09)

## Issues
1. Whole shell scrolled on Code tab instead of only CM scroller
2. FAB mis-positioned (coords vs wrong container; absolute vs tabs strip)
3. Drag vs open ambiguous
4. FAB pos persisted across workspace reopen — should reset
5. FAB white (primary) — should match slash command amber chip

## Fixes
- `overflow-hidden` on code pane, editor shell, editor pane; `[data-editor]` + `.cm-editor` contain; only `.cm-scroller` scrolls (`globals.css`)
- FAB `containerRef` = editor **pane** (not shell with tabs); default via CSS `right/bottom`
- Gesture: **short tap** opens menu; **long-press ~280ms** arms drag (amber ring/scale), then move; early move cancels both
- FAB position **in-memory only** for current workspace visit; removed from localStorage session (`editor-session.ts` no longer stores fab)
- Style: `border-amber-500/35 bg-amber-500/10 text-amber-300` like composer `/` command tag

HOST needs `/promote`.
