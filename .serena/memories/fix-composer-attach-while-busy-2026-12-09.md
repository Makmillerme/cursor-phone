# Fix: allow photo/file attach while reply is in flight (2026-12-09)

Paperclip + Gallery/Files buttons had `disabled={busy}` in `web/components/composer.tsx`, so users could type a follow-up draft during streaming but could not attach photos.

Removed those `disabled={busy}` gates. `addPhotos` already patches thread.photos without a busy check; send while busy still queues text+photos.

HOST needs `/promote`.
