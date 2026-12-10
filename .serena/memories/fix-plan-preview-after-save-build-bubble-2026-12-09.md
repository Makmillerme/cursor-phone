# Fix: plan card after save; Build bubble like normal messages (2026-12-09)

## Why preview showed early
ACP `event.type === "plan"` called `mergePlanPrompt` immediately, then async `plan-preview`. Card appeared before the `.plan.md` existed.

## Fix
Defer `mergePlanPrompt` until `plan-preview` returns `relative`. No silent open-file. Auto-accept ACP still after save.

## Why Build bubble looked different
`acp.buildPrompt` used `@{path}` → ChatInlineText path chip mid-sentence.

## Fix
i18n `{path}` without `@`; `buildPlan` sends plain path text so the bubble matches other user messages.

Files: `web/components/chat-model.tsx`, `web/lib/i18n.ts`
HOST needs `/promote`.
