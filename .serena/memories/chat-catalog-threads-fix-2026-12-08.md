# Chat catalog + threads fix (2026-12-08)

## Symptoms
Logged in, but catalog empty, threads empty, chat looked dead.

## Causes
1. Catalog only read ~/.cursor/models_cache.json; Grok uses ~/.grok/agent-host/models_cache.json. CLI fallback regex expected `id - Name` but agent prints `  - id`.
2. readHostThreads ignored meta.workspacePaths[].
3. acquire("live") tried session/load of fake id (FS_NOT_FOUND).
4. After Termux crash next-server often hung until start cursor bounce.

## Fix
- web/lib/model-catalog.ts — both caches + CLI parse
- web/lib/threads.ts — workspacePaths match
- web/lib/agent-session.ts — treat live as new
