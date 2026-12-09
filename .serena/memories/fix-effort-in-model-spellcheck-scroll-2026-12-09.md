# Effort in model menu + spellcheck off + composer scroll (2026-12-09)

## Changes
1. **Reasoning effort** moved into model Sheet at the **top** (before Fast/context/models). Removed separate effort button/sheet + `effortOpen`.
2. **Spellcheck/autocorrect panel**: composer textarea always `spellCheck={false}` `autoCorrect=off` `autoCapitalize=none` `autoComplete=off` — kills Android WebView suggestion popup (keyboard still has its own bar).
3. **Page scroll under input**: `phone-shell` `onTouchMove` always preventDefault for `.composer` (except scrollable textarea) and touches outside `[data-shell]`; `.composer { touch-action: none }` (removed `touch-manipulation` class).

Also prior: attach sheet title sr-only (`fix-attach-sheet-no-add-file-title-2026-12-09`).
Status: **DONE** — promoted to HOST.
