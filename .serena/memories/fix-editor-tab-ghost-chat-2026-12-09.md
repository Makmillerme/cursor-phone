# Investigation: Editor tab ghost-paints chat (2026-12-09)

Status: **diagnosed, not implemented** (read-only request)

## Symptom
Switch Chat → Editor (Code): chat briefly paints under/through editor empty state, then disappears; editor does not read as a clean opaque pane immediately.

## Render pattern (`web/components/phone-shell.tsx` → `Shell`)
Relative stack: `<div className="relative min-h-0 min-w-0 flex-1">`

| Pane | Mount | Inactive hide | Active stack |
|------|-------|---------------|--------------|
| Chat | Always mounted | `z-0 invisible pointer-events-none` | `z-10` |
| Terminal | Lazy `sawTerminal` | `hidden` | `absolute inset-0 z-20` |
| Browser | Always mounted | `hidden` | `absolute inset-0 z-20` |
| Code/Editor | Lazy `sawCode` | `hidden` | `absolute inset-0 z-20` |

Not Radix `TabsContent` unmount — custom absolute panes + `tab` state.

Chat uses `invisible` **on purpose** (`mem:phone-tab-thread-hydrate`): `hidden` collapsed scroller and broke streamed transcript paint; keep layout + `ChatScreen visible` → `hydrateActive` / scroll restore.

## Transparent surfaces
- `EditorScreen` empty (`!path`): flex center, **no** `bg-*` (`web/components/editor-screen.tsx`).
- Loading spinner branch: also no opaque bg.
- Only `[data-editor]` / `.cm-editor` get `#1e1e1e` in `globals.css` — empty state never hits that.
- Code pane wrapper in `Shell` also has **no** `bg-background`.

## Likely root cause
Keep-alive chat stays in the stacking context under Code (`z-0` + `visibility:hidden`). Code empty/loading is transparent at `z-20`, so chat can ghost through until chat finishes hiding / compositor settles. Matches “under empty state, then chat disappears”.

## Preferred fix (do not flip chat back to `hidden`)
1. On the Code absolute wrapper in `Shell` (and ideally Terminal/Browser wrappers too): add opaque `bg-background` so the active pane always occludes chat immediately.
2. Optionally also `bg-background` on `EditorScreen` empty + loading roots for belt-and-suspenders.

Avoid changing chat `invisible` → `hidden` without re-validating transcript hydrate (`mem:phone-tab-thread-hydrate`).
