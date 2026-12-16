# Prisma drafts + getThread (2026-12-10)

## Added
- `dbReadDraft` / `dbWriteDraft` / `dbGetThread` in `web/lib/chat-db.ts`
- `ensureWorkspaceRow` merges duplicate workspace rows (Project vs /root/cursormobile) into preferred path
- API `GET|PUT /api/drafts`
- `composer-draft.ts`: localStorage hot path + debounced server sync; `hydrateComposerDraft` for openThread
- `getThread` prefers SQLite (messages tail + full prompts)

## Verify
`dbGetThread` → 40 msgs / 84 prompts / hasMore; draft roundtrip OK. Workspace canonical `/root/cursormobile`.
