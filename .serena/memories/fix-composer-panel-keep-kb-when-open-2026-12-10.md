# Fix: composer panel hid IME when keyboard was open (2026-12-10)

## Term
**Composer panel** = toolbar chips for mode / model / attach (files+photos) under the draft field.

## Cause
`softKeyboardOpen()` used `innerHeight - visualViewport.height`. With `interactive-widget:resizes-content` / pinShell, both shrink together → always looked closed → toolbar did not preventDefault → focus stolen → IME dismissed.

## Fix (`composer.tsx`)
- Baseline viewport height while IME closed (`viewportBaselineRef` + vv resize).
- `measureSoftKeyboardOpen()` = baseline - vv.height > 120.
- Snapshot `imeVisibleRef` on toolbar pointer for sheet open.
- Closed IME: still blur so panel does not open KB; open IME: keep focus.

Builds on `mem:fix-composer-sheets-no-kb-when-closed-2026-12-10`. HOST `/promote`.
