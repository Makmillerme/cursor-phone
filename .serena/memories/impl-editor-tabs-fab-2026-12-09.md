# Implemented: editor tabs + session + floating FAB (2026-12-09)

## Shadcn note
No dedicated floating-action / FAB primitive in registry (radix-nova). Composed **Button** (`rounded-full`) + existing **DropdownMenu** (expandable list). Drag on the trigger; tap opens menu.

## Files
- `web/lib/editor-session.ts` — localStorage session per workspace (`paths`, `active`, `fab`) + global FAB pos fallback
- `web/components/editor-fab.tsx` — draggable FAB (default bottom-right), DropdownMenu: Save / Save all / Insert chat / Undo / Redo / Revert / Close / Close others / Close all / Copy path
- `web/components/editor-screen.tsx` — multi-tab strip, per-path buffers, overlay loading (no full unmount), CM history undo/redo, persist session
- `web/components/phone-shell.tsx` — insert → active thread `@path` + switch to Chat tab
- `web/lib/i18n.ts` — uk/en editor.* tool strings
- dep: `@codemirror/commands`

## Behavior
- Open from Files adds/activates tab; session restored on Code tab enter for workspace
- FAB drag threshold; position persisted
- Insert uses existing `insert(path)` into **active** thread draft (`@path`), then reveals Chat

## Status
On disk; DEV stopped. HOST needs `/promote`.
Related: `mem:fix-editor-open-files-session`, `mem:fix-editor-rerender`, `mem:remaining-open-2026-12-09`
