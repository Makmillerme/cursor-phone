# Fix: keep soft keyboard when closing composer sheets via X / outside (2026-12-09)

Swipe-dismiss already kept focus on the field. Closing with the X or by tapping outside blurred the composer and hid the keyboard; `onCloseAutoFocus preventDefault` alone only stopped Radix from focusing the trigger.

## Changes
- `composer.tsx`: `focusComposerField()`; `onComposerSheetOpenChange` refocuses on close; `onCloseAutoFocus={keepComposerFocusOnClose}` (preventDefault + focus) on mode/model/attach sheets.
- `ui/sheet.tsx`: for `data-composer-sheet`, close button gets `tabIndex={-1}` + `onPointerDown preventDefault` so the X does not steal focus.

Builds on `fix-composer-kb-sheet-autofocus-model-dedupe-2026-12-09`.
HOST needs `/promote`.
