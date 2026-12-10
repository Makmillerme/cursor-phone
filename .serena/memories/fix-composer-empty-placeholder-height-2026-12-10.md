# Fix: empty composer placeholder + height (2026-12-10)

## Bug
After clearing the composer (or sending), the field stayed tall and lost the muted placeholder («Повідомлення»).

## Cause
1. Placeholder used CSS `:empty:before`, but contentEditable left `<br>` / empty text nodes after delete, and `renderTokens` appended `createTextNode("")` for empty value — so `:empty` never matched.
2. Focused auto-resize only grew (`if needed > current`); deleting text while focused never shrank.

## Fix
- `composer-chips-field.tsx`: `data-empty` + `data-[empty]:before:content-[attr(data-placeholder)]`; `syncEmptyState` clears DOM when visually empty; no empty text node.
- `composer.tsx` height layout: empty → `min` (48px); focused shrink via pin-to-min then measure (no `height:auto`).

HOST needs `/promote`.
