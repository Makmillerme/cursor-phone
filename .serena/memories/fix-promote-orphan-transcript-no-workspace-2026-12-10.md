# Fix: chat chunk missing after promote (2026-12-10)

## Cause
1. `web/lib/transcript.ts` cached `const DIR = phoneTranscriptsDir()` at **module load**. After promote/workspace clear, appends went to `/root/.cursor-mobile/no-workspace/transcripts/<id>.jsonl` while `rememberThread` dynamically wrote `prompts[]` into the workspace `threads.json`.
2. `/api/chat` appended user+assistant only in `finally` after `session.prompt` — kill mid-turn left prompts without jsonl bubbles.

Thread `0ef63412-ebaf-4397-8a00-e1dfade4df4f`: prompts 56–58 (CLI/models/threads, draft+Back, in-app Back) lived only under `no-workspace/` until recovery.

## Recovery (done)
Spliced 6 lines from `no-workspace/transcripts/0ef63412-….jsonl` into workspace transcript **before** user «чому досі коли клавіатура…». Backup: `….jsonl.bak-promote-orphan`.

## Code
- `transcript.ts`: `fileFor` / `mkdir` call `phoneTranscriptsDir()` each time (no frozen DIR).
- `transcript.ts` `readMessages`: merge missing turns from `no-workspace/transcripts` by user id + assistant `startedAt`, then self-heal rewrite into workspace jsonl.
- `web/app/api/chat/route.ts`: `appendMessages(user)` right after session acquire; `finally` appends **assistant only**.

## Verify
`tsc --noEmit` clean. Reopen thread to hydrate recovered turns. HOST needs `/promote` for persist + CLI-update fixes.
