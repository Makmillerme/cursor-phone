# Verify: Роздуми after catalog expand (2026-12-09)

User: «супер. працює. зафіксуй це» — model sheet shows Роздуми on HOST after promote of catalog/picker fix.

## What landed
- `web/lib/model-catalog.ts`: expand variant slugs + parameterDefinitions enum → `groupModelCatalog` fills `efforts`/`fast`
- `web/components/chat-model.tsx` `pickerFromCatalog`: pool/fallback low|medium|high|xhigh when family efforts empty (Auto too)
- Composer already renders effort block at top of model sheet when `reasoning_effort` config present

## Pre-promote check (disk)
tsx `readCatalog()`: grok-4.7 efforts low/medium/high/xhigh, fast true, 64 effort families

## Status
HOST :3000 verified by user — Роздуми visible (Grok 4.7 / model menu). Do not re-promote for this fix.

Related: `mem:fix-model-catalog-efforts-expand-2026-12-09`, `mem:fix-effort-always-in-model-sheet-2026-12-09`, `mem:verify-promote-effort-always-2026-12-09`
