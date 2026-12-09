# Fix: composer above soft keyboard (2026-12-09)

## Bug
Bottom (and edit) composer often covered by the on-screen keyboard on Android WebView.

## Approach
Keep shell inside `visualViewport` via `pinShell` (already used for black-bar), strengthen keyboard signals:
- Cap shell height with `min(vv.height, innerHeight)`.
- Publish `--kb-overlap`.
- Immediate `pinShell` on `focusin` for `.composer` / `[data-edit-composer]` (no blur — only sheets blur).
- `window.resize` + VirtualKeyboard `overlaysContent=false` + `geometrychange` → schedulePin.
- Edit: `beginEdit` scrolls/focuses field after paint (`scrollIntoView` block center).

## Files
- web/components/phone-shell.tsx
- web/components/chat-screen.tsx

HOST needs `/promote`.
