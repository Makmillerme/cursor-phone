# Fix: system Back per tab, no main-tab switch 2026-12-10

## Rule
Android/Chrome Back never switches Chat / Terminal / Browser / Code. Main tabs change only via TabsTrigger. Back closes the top sheet first (`stay-in-app-back` dismiss), then the active tab's own stack.

## Behavior
- Sheets/dialogs: close via sheet-close or Escape (already in `web/lib/stay-in-app-back.ts`).
- Shell: image preview only. No Back → chat.
- PhoneShell: settings, pick ← workspace, launcher ← pick.
- Browser (`browser-screen.tsx`, prop `visible`): challenge overlay, then visit stack (`goBackInPage`). Does not run when the tab is hidden.
- Terminal (`terminal-screen.tsx`): closes the active PTY tab (not agent shell via its own close button; Back still calls `close(id)`). Hidden tab ignored.
- Editor (`editor-screen.tsx`, prop `visible`): closes the active file tab.

## Files
- `web/lib/stay-in-app-back.ts`
- `web/components/phone-shell.tsx`
- `web/components/browser-screen.tsx`
- `web/components/terminal-screen.tsx`
- `web/components/editor-screen.tsx`

Needs `/promote` before HOST :3000 shows it.
