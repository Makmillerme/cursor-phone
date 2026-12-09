# Fix: latest CLI messages missing in GUI threads (2026-12-09)

## Cause
1. `attachMessages` preferred phone `transcripts/<id>.jsonl` whenever it had any assistant text. After GUI stopped, CLI kept writing host sqlite + prompt_history; phone jsonl stayed frozen (10u/10a) while host had 16+ users.
2. Half of host assistant blobs have `pendingToolCallStartedAtMs=0`, so naive sort put them before all users.

## Fix
- `threads.ts` `attachMessages`: prefer host when richer (users/assistants/chars).
- `host-transcript.ts` `cleanUserPrompt`: strip Mobile env prefix from history prompts.
- `host-transcript.ts`: fill zero assistant timestamps as previous+1 before merge/sort.
- Rebuild + restart :3000.

## Verify
`GET /api/threads?id=7ae9467e-…` → 48 msgs, starts `user Хелоу…`, includes latest settings-package turns.
