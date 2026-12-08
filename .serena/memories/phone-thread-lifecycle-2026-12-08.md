# Thread lifecycle fixes (2026-12-08)

## Delete / close
- `removeThread`: if deleting active → `LIVE` + `fresh()` empty live view; prune cache.
- `thread-sheet.remove`: `loadThreads(true)` on success; `setOpen(false)` when deleted active.

## openInTui
- `threads.ts`: block DELETE only if `active_sessions.json` has matching `session_id` **and live pid** (`pidAlive`), same idea as `heldByOther`.
- API DELETE already `dropSession` then `deleteThread`.

## Load / open
- GET `/api/threads` try/catch → 503 `{ error, threads: [] }`.
- `choose`: require `response.ok` + `body.thread`.
- Boot: after `loadThreads` open latest + `hydrateActive()`.

## Create
- `evictIdleSessions` before `ensureCapacity` in `createThread` / ensureCapacity.

## Size
- List summaries: `prompts: []`, `messages: []` (title kept).
- Client: `recentIdsRef` + `pruneThreadViews` keep LIVE + active + 5 recent (+ busy/queued).

Files: `chat-model.tsx`, `thread-sheet.tsx`, `threads.ts`, `api/threads/route.ts`, `agent-session.ts`.