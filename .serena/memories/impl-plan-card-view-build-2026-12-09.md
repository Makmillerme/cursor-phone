# Plan card after CreatePlan (View plan + Build)

Date: 2026-12-09

## UX
After a plan file exists (ACP `cursor/create_plan` or native CreatePlan → `~/.cursor/plans/*.plan.md`), chat shows a non-blocking card:
- short preview (overview + plan body)
- bottom row: **View plan** (white text, left) | **Build** (amber pill, right)
- No Reject; user can keep chatting without Build
- View plan opens the `.plan.md` in the Code editor (including `/root/.cursor/plans/...`)
- Build → accept if needed, `setMode("agent")`, dismiss card, preload plan file without forcing Code tab

## Files
- `web/lib/plan-parse.ts` — client-safe parse/extract
- `web/lib/plan-files.ts` — `resolveAllowedPlanPath`, disk read, workspace save
- `web/lib/workspace.ts` — allow resolve under `CURSOR_HOME/plans` and workspace `.cursor/plans`
- `web/lib/agent-session.ts` — toolPaths also scrape `*.plan.md` from tool text
- `web/components/acp-prompts.tsx` — PlanPrompt layout rewrite
- `web/components/chat-model.tsx` — auto-accept ACP after preview; hydrate card from CreatePlan tool completion

## Promote
On disk; HOST needs `/promote`.
