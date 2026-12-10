# Tabs / KB / browser home / Shell in chat (2026-12-09)

Plan: `.cursor/plans/tabs-and-keyboard.plan.md`

## Editor tabs after FileSheet
- `openTab` no longer depends on `active` (uses `activeRef`); effect `[path, openRev, sessionReady, openTab]` no longer re-forces FileSheet path when user switches tabs.
- File: `web/components/editor-screen.tsx`

## Composer keyboard
- Mode/model/effort/attach option rows: `tabIndex={-1}` + `onPointerDown preventDefault`.
- Close refocus only via `onCloseAutoFocus` (removed duplicate from `onComposerSheetOpenChange`).
- After send and after gallery/files attach: `blurComposerField()` + `keepKeyboardRef=false` so KB does not reopen.
- File: `web/components/composer.tsx`

## Browser home
- `visit.kind === "home"`: CursorWordmark + `browser.homeHint` + shortcut chips → `place(url)`.
- i18n uk/en `browser.homeHint`.
- Files: `web/components/browser-screen.tsx`, `web/lib/i18n.ts`

## Shell always visible in chat
- Expanded `isShellishStep` (run_terminal_cmd, execute_shell_command, serena shell, agent shell, …).
- `normalizeToolKind` in `chat-model.tsx` maps shell-like ACP tools to `kind: "shell"` so `ShellCommandBlock` («Виконання команди») renders.
- Files: `web/components/assistant-message.tsx`, `web/components/chat-model.tsx`

## Chronology follow-up
- `renderParts` previously hoisted all shell steps above other tools; now walks `part.steps` in order (ShellCommandBlock interleaved with ToolsBlock runs). See `mem:fix-shell-command-chronology-render-2026-12-09`.

HOST needs user `/promote`.
