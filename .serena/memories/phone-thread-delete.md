# MCP list + thread delete race

- Settings MCP hides builtin `cursor-phone` (`apply()` filters `!server.builtin`). Still in ~/.cursor/mcp.json via `ensurePhoneMcp`.
- Thread delete flicker: GET `/api/threads` returned stale in-memory list after delete (invalidate only zeroed `at`). Inflight `listThreadSummaries` could rewrite the deleted id. Client poll then restored the row until the slow host scan finished.
- Fix: tombstone first, `invalidateThreadList(id)` bumps generation, drops id from cache immediately, ignores stale inflight. Client `forgetThread` hides the id so refetch cannot resurrect it. `restoreThread` on failed DELETE.
