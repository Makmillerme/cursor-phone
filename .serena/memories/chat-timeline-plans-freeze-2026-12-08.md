# Chat timeline + plans + freeze (2026-12-08)

## Tools collapsible
`ToolsBlock` no longer force-opens on `running`. User-controlled `open` + `userCollapsed`; one-shot auto-expand when running starts if user has not collapsed.

## Chronological parts
- `web/lib/assistant-parts.ts`: `AssistantPart` thought|tools|text; append/upsert helpers; legacy bridge.
- `chat-model.tsx`: assistant `parts[]` source of truth; SSE text/thought coalesced ~32ms; tool/image/plan flush first; `patchAssistant`/`withParts`.
- `assistant-message.tsx` renders parts in order.
- Transcript/`messageFrom` hydrate via `partsFromLegacy`.

## Plans
- `PlanPrompt`: fixed `h-[85dvh]` sheet, body `overflow-y-auto`, busy/doneRef, accept/reject via `/api/chat/client`.
- Accept writes `workspace/.cursor/plans/{slug}_{id}.plan.md` (`plan-files.ts`) and returns ACP `planUri`.
- Customize tab **Plans** lists `.cursor/plans` and opens in Code.

## Freeze mitigations
Stream coalesce + no collapsible thrash + plan sheet overflow.
