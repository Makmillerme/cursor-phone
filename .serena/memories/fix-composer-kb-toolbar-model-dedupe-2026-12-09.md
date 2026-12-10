# Fix: composer toolbar keeps keyboard; dedupe model picker (2026-12-09)

## Keyboard
Toolbar buttons (mode/model/attach/send/stop) use `onPointerDown preventDefault` so the field does not blur.
Composer sheets marked `data-composer-sheet`; `phone-shell` skips blur for those (settings/threads still blur).

## Model duplicates
- `groupModelCatalog`: skip `auto` when `default` exists; skip same display-name families.
- Composer `modelChoices`: dedupe by id (auto/default) and by lowercased name.

Files: `composer.tsx`, `phone-shell.tsx`, `model-variant.ts`
HOST needs `/promote`.

Hardened further in `fix-composer-kb-sheet-autofocus-model-dedupe-2026-12-09` (Radix onOpenAutoFocus + modelNameKey alias collapse).
