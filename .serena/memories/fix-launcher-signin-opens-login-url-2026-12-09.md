# Fix: launcher «Увійти в Cursor» did not open login page (2026-12-09)

## Cause
`ProjectLauncher.loginAndOpenBrowser` POSTed the auth URL to `/api/browser`, but BrowserScreen + EventSource only mount in the **workspace** shell. On the home launcher phase there is no browser tab, so the URL was discarded.

## Fix
- `web/lib/open-external.ts`: `firstHttpUrl` + `openExternalUrl` via `termux-open-url`.
- `app/api/setup/login/route.ts`: on first URL from `agent login`, open externally and SSE `{type:"url",url}`.
- `project-launcher.tsx`: handle url event, `window.open`, show «Відкрити сторінку входу» link.
i18n `launcher.openLogin`.
- `agent login` env `NO_OPEN_BROWSER=1` so Mobile owns opening.

Rebuild + start HOST :3000.
