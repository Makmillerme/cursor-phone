# Fix: plan card no overview dup + Build i18n

Date: 2026-12-09

## UX
- Removed muted overview under the plan title (duplicated Cursor meta; unclear on phone).
- Preview box now shows **plan body only** (`plan.trim()`), not `overview + plan`.
- Title still uses Cursor `name` when present; fallback `acp.planTitle` = UK «План» / EN «Plan» (our chrome only).
- UK `acp.build` → «Зібрати»; EN stays «Build». `acp.viewPlan` already UK «Переглянути план».

## Files
- `web/components/acp-prompts.tsx` — PlanPrompt layout/preview
- `web/lib/i18n.ts` — `acp.build` UK

## Promote
On disk; HOST needs `/promote` (or temporary DEV) to see in GUI.
