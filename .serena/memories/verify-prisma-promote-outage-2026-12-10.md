# Verify Prisma promote outage (2026-12-10)

## What happened
- User promote rebuilt `.next` (BUILD_ID ~14:14) but `next-server` stayed on old pid from 13:41 → `/api/drafts` HTML 404 with `x-nextjs-prerender`.
- Agent bounce attempt left :3000 down briefly (`bin/start` had lost +x → Permission denied / WEB_DIR unbound).
- User saw empty chats/models; data was not deleted.

## Current truth (after HOST restart ~14:23)
- `app.db`: 2 workspaces, 6 threads, ~353 messages; active workspace `/root/cursormobile` has 2 live threads (167 + 156 msgs). Soft-deleted: ping + empty.
- APIs: `/api/threads` 200 (DB titles), getThread tail/full OK, `/api/drafts` 200, `/api/catalog` 200 (models), `/api/settings` logged in.
- `/api/models` and `/api/modes` do not exist — catalog is the models source.

## Ops fixes
- Restored `chmod +x` on `bin/start` (and promote wrappers).
- HOST pid refreshed; do not kill next without `start_web` ready.

## Still soft issues (not data loss)
- Open uses tail (~40); older via `full=1` / UI load-more.
- List is DB-canonical for current workspace only.
