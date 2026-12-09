# Fix empty Роздуми in model sheet (catalog expand)

## Symptom
After promote of effort-in-sheet UI, model menu (Auto / Grok 4.7) still showed only Контекст + model list — no «Роздуми».
HOST BUILD_ID ~11:39; catalog/picker fix landed ~11:43 on disk → HOST stale until next promote.

## Root cause
`pickerFromCatalog` reads `catalog.efforts[family]` from `groupModelCatalog`.
`readCatalogUncached` previously pushed only base model ids from `models_cache.json`, so variant slugs (`grok-4.7-high`, …) were never grouped → empty efforts.
Composer already renders effort when `reasoning_effort` config exists; empty options = invisible section.

## Fix — **DONE** (HOST verified; see `mem:verify-promote-catalog-efforts-2026-12-09`)
1. `web/lib/model-catalog.ts` — expand `legacySlug` / effort(+fast) variant rows; fallback to `parameterDefinitions` enum when no variants.
2. `web/components/chat-model.tsx` `pickerFromCatalog` — if efforts empty, pool all families or fallback `low|medium|high|xhigh` (covers Auto too).

## Verify
tsx: `readCatalog()` → `efforts["grok-4.7"]` populated; Fast when variants include fast.
After promote: model sheet should show Роздуми above model list for Auto and Grok 4.7.

Related: `mem:fix-effort-always-in-model-sheet-2026-12-09`, `mem:verify-promote-effort-always-2026-12-09`, `mem:rule-no-auto-promote-wait-user-ok`
