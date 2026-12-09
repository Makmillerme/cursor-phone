# Composer paste + Enter

- `web/components/composer.tsx` textarea: `onPaste` pulls clipboard `file` items into `onAttach`.
- Enter does **not** submit. Soft keyboard next-line / Enter inserts newline (`enterKeyHint="enter"`). Send only via `data-send` button / form submitter guard.
- Slash menu open → Enter (no Shift) picks first match.
- Shift+Enter: native newline (no intercept).
