# Verify: plan card View plan + Build

Date: 2026-12-09

## Result: PASS (API + markers; live CreatePlan click left to user)

Smoke on temporary DEV `:3001` (then `start cursor dev stop`).

### Checked
- `GET /api/files?edit=1&path=/root/.cursor/plans/verify-gui-pack.plan.md` → 200 on DEV and HOST; returns `{ path, text }` (CreatePlan hydrate path).
- Frontmatter parse OK: name `Verify GUI pack`, overview present, 4 todos, body ~2859 chars.
- `PlanPrompt`: preview + left `acp.viewPlan` (`text-white/90`) + right Build (`bg-amber-600`); no Reject.
- `chat-model`: CreatePlan/`*.plan.md` tool-done → fetch edit + `setPlanPrompt(requestId:0)`; ACP `plan` event → plan-preview + auto-accept + card stays.
- `chat-screen`: `onBuild` → `setMode("agent")` + `clearPlan`; `relativePath` wired.
- `resolveAllowedPlanPath` allows `CURSOR_HOME/plans` and workspace `.cursor/plans`.
- i18n: UK `Переглянути план` / EN `View plan`; Build unchanged.
- `open_page` http://127.0.0.1:3001 during smoke.

### BUILD / promote
- HOST BUILD_ID `FR6G3Np0_fYDCrtyTktcO` mtime newer than `acp-prompts.tsx`, `chat-model.tsx`, `plan-files.ts`, `plan-parse.ts` (sources not stale vs build).
- Chunks contain `acp.viewPlan` / related markers — plan card already in HOST build; no extra promote needed for this pack alone.

### Not exercised live
- End-to-end CreatePlan tool → card appear → View opens Code → Build switches agent (needs a real plan-mode turn in chat).

### Related
- impl: `impl-plan-card-view-build-2026-12-09`
