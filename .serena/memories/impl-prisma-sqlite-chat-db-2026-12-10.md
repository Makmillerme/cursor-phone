# Prisma + SQLite chat store (2026-12-10)

## Decision
Mobile GUI chat/app persistence → Prisma 6.19 + SQLite. CLI remains AI engine only.

## Layout
- DB file: `/root/.cursor-mobile/app.db` (`DATABASE_URL` / `web/.env.example`)
- Schema: `web/prisma/schema.prisma` — Workspace (path+aliases), Thread, Message(seq), Draft, Meta
- Client: `web/lib/db.ts`
- Store: `web/lib/chat-db.ts` — ensureWorkspaceRow, dbListThreads, dbGetMessages(tail), dbAppend/Replace, soft delete, one-shot `ensureJsonlImported`

## Wire
- `transcript.readMessages` / `readMessagesPage` prefer DB
- `appendMessages` / `rewriteMessages` dual-write DB+jsonl
- `threads.listThreads` prefers DB; touch/delete sync DB

## Verify
Import of current workspace: thread `0ef63412` → 165 messages; listThreads returns rows; `tsc --noEmit` clean.
Scripts: `npm run db:generate|migrate|push|studio`.

## Next
Drafts table wiring; stop relying on path-encoded workspace dirs; promote HOST after OK.
