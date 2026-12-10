# Unified launcher home + Build at chat end (2026-12-09)

## Pack B — setup merged into ProjectLauncher
- Boot (`phone-shell.tsx`): no workspace → always `launcher` (no SetupWizard phase). `onLoggedOut` → `launcher` (was stale `setup`).
- `project-launcher.tsx` home now has:
  - White account button (same classes as SettingsSheet trigger): logged-in email → settings; else «Увійти в Cursor» → `loginAndOpenBrowser`.
  - `loginAndOpenBrowser`: POST `/api/setup/login`, parse first http(s) URL from SSE → POST `/api/browser` `{url, reveal:true}` (in-app Browser, no `<pre>` dump).
  - Compact CLI card (install/check/update + Progress) + optional container ack row.
  - Open/Clone/SSH soft-gated via `requireReady` (toast `setup.notFound` / `launcher.signIn`).
- i18n: `launcher.signIn` uk/en.
- `setup-wizard.tsx` left on disk but unused by boot.

## Build / Зібрати at end
- `buildPlan` already appends via `runPrompt` (`...thread.messages` + new user+assistant) or queues when busy — never inserts beside mid-chat plan card.
- `chat-screen` `onPlanBuild`: `buildPlan` + `jumpToBottom` + rAF `jumpToBottom` so viewport follows even when card is higher in the thread.

## Verify
- `npx tsc --noEmit` in `web/` — clean.
- HOST needs user `/promote` (no auto-promote).

## Related
- Pack A edit/resend truncate + D keepKeyboard-if-focused + C ShellCommandBlock «Виконання команди» done in same session.
