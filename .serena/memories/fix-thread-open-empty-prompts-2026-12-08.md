# Fix: tap thread opened as empty «Новий тред» (2026-12-08)

## Symptom
Left sheet listed threads with titles, but choosing one showed an empty chat / «новий тред».

## Causes
1. `listThreadSummaries` strips `prompts`/`messages` to `[]` for light list payload.
2. `getThread` reused that stripped cache row → `attachMessages` had no prompts → empty messages (transcripts empty; host sqlite tiny).
3. `mergeReplay` ignored user-only replay when a stale empty view already existed for the id.
4. Concurrent: `:3000` was down; `/root/Project/cursormobile` bind was empty after crash.

## Fix
- `web/lib/threads.ts` `getThread`: reload prompts from phone store + prompt_history before `attachMessages`.
- `web/components/chat-model.tsx` `mergeReplay` / `openThread` / `hydrateActive`: apply payload onto empty idle views.
- Remounted bind + `next build` + `start cursor`.

## Verify
`GET /api/threads?id=7ae9467e-…` returns prompts+messages > 0 (was effectively empty open).
