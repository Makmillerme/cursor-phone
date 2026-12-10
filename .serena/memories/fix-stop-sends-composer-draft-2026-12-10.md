# Fix: Stop ghost-sends composer draft (2026-12-10)

## Bug
Tapping Stop while the composer had text/files also posted that draft as a new chat message.

## Cause
`composer.tsx` swapped two buttons: busy → Stop (`type=button`), idle → Send (`type=submit`). `stop()` aborted the stream and set `busy=false` before the tap gesture finished, so the Send button remounted under the finger and the leftover click submitted the form.

## Fix
One stable `type=button` action control: Stop when `busy`, Send via `onClick` when idle (no remount). Form `onSubmit` also returns early while `busy`.

File: `web/components/composer.tsx`
HOST needs `/promote`.
