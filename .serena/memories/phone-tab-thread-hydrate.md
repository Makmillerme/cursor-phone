# Tab switch missing thread text (2026-12-08)

Cause: Chat/Terminal/Browser used Tailwind `hidden` (display:none). Hidden scroller height collapsed, streamed assistant text often did not paint; listThreads also strips messages so the 12s poll could not hydrate replies.

Fix:
- Chat pane stays mounted with `invisible` (keep layout/stream) when leaving Chat; Terminal/Browser use `hidden` so they do not overlay.
- `hydrateActive()` on Chat becoming visible fetches `GET /api/threads?id=` and `mergeReplay` if remote assistant text is longer.
- `openThread` / poll use the same merge (do not skip once any local assistant snippet exists).
- ChatScreen ResizeObserver + scroll restore on `visible`.

Verified: Terminal → Chat restores full assistant transcript; panes no longer overlay.
