# Chat photo preview modal (2026-12-09)

## Request
Click photos in chat → modal so user can recall what was attached.

## Changes
- `web/components/image-preview-dialog.tsx` — accepts optional `src` / `title` besides workspace `path`; data URLs work; subtitle hidden when no path (avoids dumping base64).
- `web/components/chat-screen.tsx` — user bubble thumbs are buttons; open `ImagePreviewDialog` with data URL + filename.
- `web/components/assistant-message.tsx` — assistant image steps open the same dialog on click.
- `phone-shell` file preview still uses `path=` only (unchanged).

## Note
HOST :3000 needs explicit promote to show; DEV was down while coding.
