# Fix: composer draft lost on leave directory/Cursor (2026-12-10)

## Cause
Draft wrote via 250ms debounce only; leave workspace/app unmounted ChatProvider before timer. Also Project vs /root/cursormobile were different draft keys.

## Fix
- composer-draft.ts: canonical key /root/cursormobile + alias read/write.
- chat-model.tsx: flush on pagehide/beforeunload/visibility hidden + unmount.

HOST `/promote`.
