# Terminal mobile key bar (2026-12-08)

## Goal
Compact 2-row accessory keys above soft keyboard (composer-like footer), without lifting the whole page. Shell already pins `[data-shell]` height to `visualViewport`.

## Shadcn
No dedicated terminal keyboard. Added `@shadcn/toggle`, `@shadcn/button-group`, `@shadcn/kbd` (kbd unused in UI; toggles+buttons used).

## Files
- `web/lib/term-keys.ts` — `TermMods`, `TERM_KEY_SEQ`, `applyTermMods` (Ctrl/Alt/Shift one-shot; Caps latch; Ctrl+letter → C0; Alt+ch → ESC+ch).
- `web/components/terminal-key-bar.tsx` — 2 rows: Ctrl/Alt/Shift/Caps + Esc/Tab/Enter/Bksp; arrows + Home/End/PgUp/PgDn. `pointerdown` `preventDefault` keeps xterm textarea focus / soft keyboard open.
- `web/components/terminal-screen.tsx` — `UserTermPane` owns mods+inject; `TermPane` remaps `onData` via modsRef; key bar `onSend` → injectRef (urgent flush). Agent pane stays read-only without bar.
- i18n `term.keys.*` uk/en for aria-labels.

## UX
Tap Ctrl → type letter on phone keyboard → control char; modifiers clear after one char (except Caps).
