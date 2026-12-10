# Verify: composer draft persist (2026-12-10)

## Status: OK in code
- `web/lib/composer-draft.ts` — localStorage `cursor-mobile:composer-draft:<workspace>:<thread>`
- `setDraft` debounced 250ms → `writeComposerDraft`; wipe on send via `clearComposerDraft`
- Restore: mount effect + `openThread` via `readComposerDraft`
- Requires non-empty workspace key (`write`/`read` no-op if workspace empty) — brief race before `/api/workspace` returns is possible but rare

Related: pinch-zoom/draft perf memory mentions draft persist.
