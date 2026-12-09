# Fix: plan built chrono + photo carousel (2026-12-09)

## Bugs (HOST screenshots)
1. Plan preview stuck at bottom while Build/agent work continued **above** the card; Build button stayed after «Зібрати».
2. User-bubble photo carousel: tiny/squashed thumbs, h-scroll felt broken.

## Causes
- `afterMessageId` recomputed on every `setPlanPrompt` (tool `.plan.md` hydrate during Build) → card re-anchored to latest message.
- `buildPlan` cleared the card (`null`) but hydrate recreated it with Build; `PlanPrompt.build()` also called `onDone`→`clearPlan` then hydrate raced.
- Thumbs used `h-24 w-auto` (portrait → tiny width); vertical chat pan stole horizontal gestures.

## Fixes
- `AcpPlanPrompt.built`; `buildPlan` sets `built:true` (keeps card); `PlanPrompt` hides Build when `built`; Build no longer calls `onDone`.
- `mergePlanPrompt` freezes `afterMessageId` + preserves `built` on updates.
- Carousel: fixed `h-28 w-[5.25rem]` + `object-top`, `touchAction: pan-x`, stopPropagation on touch start/move.

## Files
- web/components/chat-model.tsx
- web/components/acp-prompts.tsx
- web/components/chat-screen.tsx

HOST needs `/promote`.
