# Build queue / Jump KB / Plan usage / editor+files flicker (2026-12-09)

## Build (Зібрати) while agent busy
- `buildPlan` already queued when `busy`; now **does not clear** draft/photos/command or `wipeDraftPersist`.
- Idle path: only sets `modeId: "agent"`, then `runPrompt` — composer text stays.
- Plan Build button: `tabIndex={-1}` + `onPointerDown preventDefault` so it does not steal focus / dismiss KB.
- Files: `web/components/chat-model.tsx`, `web/components/acp-prompts.tsx`.

## Jump «Вниз»
- Same pattern: `tabIndex={-1}` + `onPointerDown preventDefault` then `jumpToBottom` — scroll only, keep soft keyboard if composer focused.
- File: `web/components/chat-screen.tsx`.

## Plan & Usage immediate used%
- Prefetch `agent usage` into sessionStorage when Settings sheet opens (`prefetchPlanUsage`).
- `PlanAbout` stays mounted (`hidden` when other tabs) with `active={sheetOpen && section==="plan"}`; paints cache on activate then refreshes.
- File: `web/components/settings-sheet.tsx`.

## Editor / Files first-open flicker
- Editor: do not mount CodeMirror until buffer finished first load (spinner instead of empty→content blink); skip `loading:true` when buffer already has visible content; `loadedFor` via ref (not effect dep).
- Files: DirNode soft-refresh when cached; sheet open uses `loadRoot(false)` instead of immediate `refreshCachedDirs` force blank; root `loading` init from `peekDir("")`.
- Files: `web/components/editor-screen.tsx`, `web/components/file-sheet.tsx`.

## Verify
- `npx tsc --noEmit` clean.
- HOST needs user `/promote`.
