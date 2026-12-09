# Fix: edit composer chrome + spellcheck (2026-12-09)

## Bugs
- Compact/edit composer looked squashed (tight py/min-h, flat stack).
- Autocorrect/spellcheck panel returned: `ComposerChipsField` contentEditable had no `spellCheck={false}` (main input). Compact Textarea already had it but needed extra WebView attrs.

## Fixes
- `composer-chips-field.tsx`: `spellCheck={false}`, `autoCorrect/Capitalize/Complete=off`, `data-gramm*=false`.
- Compact `Textarea`: taller `min-h-12`/`max-h-32`, `rows={2}`, muted field chrome, same anti-spell attrs + `inputMode=text`.
- Compact form: more padding/gap, `h-9`/`size-9` controls, larger photo chips, inner column gap.

## Files
- web/components/composer.tsx
- web/components/composer-chips-field.tsx

HOST needs `/promote`.
