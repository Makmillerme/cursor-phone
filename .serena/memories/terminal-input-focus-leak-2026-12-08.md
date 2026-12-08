# Terminal junk input / focus leak (2026-12-08)

## Symptom
User saw random commands in user PowerShell (`gtrfed`, keyboard mash) and empty repeated PS prompts. Not agent injection — live keystrokes to node-pty.

## Cause
- `TerminalScreen` stays mounted under CSS `hidden` when leaving nav Terminal.
- Inner pane kept `active=true` for the selected PTY tab → xterm stdin/focus stayed live.
- Soft keyboard / residual focus could still feed `onData` → POST `/api/pty` input.
- Resize storm (120ms) while keyboard opens also spam-repaints PS prompts.

## Fix
- `TerminalScreen({ visible })` from `phone-shell` (`visible={tab==="terminal"}`).
- Pane `active={visible && tab.id===active}` → blur + `disableStdin` when inactive; gate `onData`/`queueInput`/`inject`/`resize` via `activeRef`.
- Key bar only when pane active; resize debounce 280ms; don’t flush inputBuf on dispose if inactive.

## Files
- `web/components/terminal-screen.tsx`, `web/components/phone-shell.tsx`