# Fix: dock edit composer in footer above keyboard (2026-12-09)

## Bug
Inline mid-chat compact edit Composer was covered by Android soft keyboard (Gboard). `pinShell` + `scrollIntoView` were not enough when the field sat in the message list.

## Fix
- One footer `Composer` instance: props switch on `editingId` (edit draft/photos/config vs normal). `key` remounts on enter/exit edit. Wrapper always has `editComposerRef`; `data-edit-composer` only while editing.
- Full non-compact chrome (same as normal send composer).
- Message list muted placeholder for the edited bubble.
- `beginEdit` focuses footer field after paint; outside-click `cancelEdit` via `editComposerRef.contains`.

## Files
- `web/components/chat-screen.tsx`

HOST needs `/promote`. Do not auto-promote.
