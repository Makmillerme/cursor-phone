# Fix: mode/model/attach must not open soft keyboard when IME closed (2026-12-10)

## Symptom
З закритою клавіатурою вибір режиму / моделі / файлів / фото відкривав IME.

## Cause
Android часто ховає IME, лишаючи focus на chips field; `keepKeyboardRef` брав лише `focusedRef` → `onCloseAutoFocus` знову `focus()` → KB.
Chips field не мав onFocus/onBlur (focusedRef лише з onChange).

## Fix
- `softKeyboardOpen()` via `visualViewport` (innerHeight - vv.height > 140)
- Sheet open: `keep = focused && softKeyboardOpen()`; інакше `blurComposerField()`
- Toolbar `preventDefault` лише коли KB реально відкрита
- `ComposerChipsField` onFocus/onBlur → sync `focusedRef`

Files: `composer.tsx`, `composer-chips-field.tsx`
HOST: `/promote`
