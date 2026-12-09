# Gallery sheet + black bar + composer page scroll (2026-12-09)

## Cause
1. Unified paperclip `<input type=file multiple>` without `accept` on this Android WebView shows Camera/Video/Files/Other — **no Gallery**. Gallery needs `accept="image/*"`.
2. Black strip under toolbar + drag composer chrome → whole page black: `pinShell` forced `top=0` and ignored `visualViewport.offsetTop`/`offsetLeft`; document overscroll moved the visual viewport away from the fixed shell.

## Fix — **DONE** (promoted to HOST)
- `composer.tsx`: paperclip opens bottom Sheet with **large** Gallery (`accept=image/*` multiple) + Files (no accept) buttons; i18n `pickGallery`/`pickFiles` restored.
- `phone-shell.tsx`: `pinShell` sets `top=offsetTop`, `height=viewport.height`, `transform` folds `offsetLeft`; non-passive `touchmove` preventDefault except scrollables / sheet / terminal / editor.
- `globals.css`: `html,body` overflow hidden + overscroll none; `.composer` touch-action manipulation; textarea `pan-y`.

## Note
`accept=image/*`+multiple may still return 1 file on some Android galleries (known); prefer working Gallery over broken unified chooser.
