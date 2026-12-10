# Fix: composer draft vanishes when thread messages load (2026-12-10)

## Why
1. Autoload `openThread` set `draftRef = keepDraft` from new thread only — wiped LIVE/in-progress typing.
2. `hydrateActive` used `fresh(prompts, replay)` when `messages.length === 0` → `draft: ""`, and Composer accepts empty parent value (`value === ""` → clear local text).

## Fix (`chat-model.tsx`)
- `openThread`: keepDraft also from `draftRef` + LIVE draft; write to thread storage.
- `hydrateActive`: preserve draft/photos across fresh/mergeReplay.

HOST `/promote`.
