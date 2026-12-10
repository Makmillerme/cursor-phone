# Promote: missing bubbles (2026-12-10)

## What user saw
After promote, message bubbles looked missing; asked which prompts had no assistant reply.

## Unanswered in thread 0ef63412 (no assistant immediately after)
1. `через мсп запуш`
2. short `долай серену… і .cursor теж.` (longer duplicate got the MCP-batch reply)
3. current report about missing bubbles

## Causes
1. **Dual phone stores**: `%2Froot%2Fcursormobile` (78 prompts / 155 msgs) vs stale `%2Froot%2FProject%2Fcursormobile` (65 / 128). Path flip after promote showed old transcript.
2. **Fast open tail** (`readMessagesPage` large-file path) skipped `no-workspace` orphan merge — would hide promote-orphan turns.

## Fix
- `readMessagesPage`: if orphan jsonl exists → full `readMessages` heal then slice.
- Synced this thread transcript + threads.json prompts (78) into both workspace buckets; project bak `*.jsonl.bak-stale-project`.

## Note
HOST needs promote to pick up code fix; data sync already on disk.
