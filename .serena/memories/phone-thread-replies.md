# Thread replies (2026-12-07)

prompt_history.jsonl stores only the user's prompts. Assistant text for a TUI session lives in agent-host session.sqlite blobs (role assistant, content type text), ordered by pendingToolCallStartedAtMs. The phone list previously showed prompts plus grok-last-turn-summary.

lib/host-transcript.ts reads that sqlite through process.getBuiltinModule("node:sqlite") because the bundler cannot externalize require("node:sqlite"). Messages are cached by the sqlite and wal stamp. A phone transcript that already has assistant text still wins. Opening a thread that only had user lines now replaces them with the replay, and the 3s poll does the same while the thread is idle.

Verified on 671054ea: 24 user messages and 49 assistant messages. Page pid 27130.
