# Fix: composer toolbar keyboard + stronger model dedupe (2026-12-09)

## Keyboard stays up on toolbar
Root cause beyond `onPointerDown preventDefault`: Radix Sheet `onOpenAutoFocus` moves focus into mode/model/attach sheets and dismisses the soft keyboard.

- Composer `SheetContent` (mode/model/attach): `onOpenAutoFocus` + `onCloseAutoFocus` `preventDefault`, still `data-composer-sheet`.
- Toolbar buttons: `tabIndex={-1}` + `onPointerDown preventDefault` (mode/model/attach/send/stop + slash picks).
- `phone-shell` still skips blur for `data-composer-sheet`.

## Model duplicates
Cache has alias families with the same display name, e.g. `claude-4.5-sonnet` vs `claude-sonnet-4-5`, `cursor-grok-4.6` vs `grok-4.6`.

- `modelNameKey()` normalizes labels (alphanumeric only after `cleanDisplayName`).
- `groupModelCatalog` collapses by that key; prefers non-`cursor-` / dotted ids via `preferFamilyId`; remaps merged variant `.family` to the kept id.
- Composer `modelChoices` also dedupes with `modelNameKey`.

Files: `web/components/composer.tsx`, `web/lib/model-variant.ts`
HOST needs `/promote` (user runs).

Follow-up: `fix-composer-sheet-close-keep-kb-2026-12-09` restores focus after X / outside dismiss.
