# Verify: smoke plan Тест Build (2026-12-09)

User pressed Build on `/root/.cursor/plans/plan-calldd42.plan.md` (smoke Тест).

## Result
All todos already implemented on disk from `fix-plan-built-chrono-carousel-2026-12-09` — no further code edits for this smoke.

| Todo | Code |
|------|------|
| see-card | `afterMessageId` + Fragment in `chat-screen.tsx` |
| view-plan | `PlanPrompt.viewPlan` → open-file |
| build-hide | `built:true` in `buildPlan`; Build hidden; `mergePlanPrompt` freezes anchor |
| msg-below | `send()` does not clear plan; new msgs after frozen anchor |
| carousel | `h-28 w-[5.25rem]` + pan-x / stopPropagation |

HOST still needs user `/promote` to verify in GUI.
