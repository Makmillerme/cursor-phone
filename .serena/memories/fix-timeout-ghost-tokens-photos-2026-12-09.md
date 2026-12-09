# Pack: Plan timeout / editor ghost / context tokens / multi-photo (2026-12-09)

Status: **DONE** — on HOST (later gallery `accept=image/*` restored intentionally; multi-pick limit remains — see remaining-open).

1. Plan: client 20s, server usage 18s; soft-fail timeout when cache has usage.
2. Editor: bg-background on Code/Terminal/Browser + empty/loading.
3. ContextTokenBadge always shows (fallback 200k); SheetTitle w-full; withSetup fillContext.
4. Multi-photo: gallery without accept=image/*; richer mergeReplay/carryUserMedia; MIME probe createImageBitmap.
