# Composer paste + Enter send

- `web/components/composer.tsx` textarea: `onPaste` pulls clipboard `file` items (images/files) into `onAttach` via `DataTransfer` (same path as paperclip / `prepareAttachment`).
- Enter (no Shift, not composing) submits when `canSend && !busy`; Shift+Enter keeps newline. Slash menu open → Enter picks first match.
- `enterKeyHint="send"`.
- Form submit still gated by `data-send` button for click path.
