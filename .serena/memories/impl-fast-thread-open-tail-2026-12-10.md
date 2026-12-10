# Fast thread/chat open (2026-12-10)

## Problem
Opening a thread awaited full `GET /api/threads?id=` (entire jsonl + host merge) before UI switch → freeze on large chats.

## Changes
- `web/lib/transcript.ts`: `TRANSCRIPT_OPEN_TAIL=40`, `readMessagesPage` (byte-tail for large files), keep full `readMessages` for edit/heal.
- `web/lib/threads.ts`: `getThread(id, { tail })` default tail; `hasMoreOlder` on Thread; fast path skips host merge.
- `web/app/api/threads/route.ts`: `?tail=` / `?full=1`.
- `thread-sheet` `choose`: instant `openThread` from list cache + background `hydrateActive({ force })`.
- `chat-model`: boot does not await hydrate; poll hydrates only when `updatedAt` differs; `loadEarlierMessages` → full; expose `hasMoreOlder`.
- `chat-screen`: "Раніше в чаті" / Earlier messages button.

## Not in v1
Message list virtualization / IndexedDB (next if still janky on huge tails).

## Verify
`npx tsc --noEmit` clean after fix of `indexOf("\n")` in transcript tail reader.
