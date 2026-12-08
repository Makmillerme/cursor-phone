MCP web UIs (Serena dashboard, MCP Inspector, similar localhost dashboards) open in the phone Browser tab, not the OS browser.

How:
- ACP local spawn and agent PTY get `phoneBrowserEnv()` (`web/lib/phone-browser-env.ts`): `BROWSER` → `web/scripts/open-in-phone-browser.cmd` (Windows) or `.sh` (Unix), `PYTHONPATH` → `web/scripts/phone-pythonpath/sitecustomize.py` (patches `webbrowser.open`), PATH prepend `web/scripts/phone-browser-bin` (`xdg-open`, `open`, `termux-open-url`). Wrapper POSTs `{url, reveal:true}` to `/api/browser`.
- Chat scrapes localhost URLs; `isMcpWebUi` (ports 24282/6274/6277 or path dashboard|inspector|serena) reveals the Browser tab. Same-origin phone URL is skipped. Other localhost (dev servers) stay quiet until tapped.
- `PHONE_RULES` + `open_page` tell the CLI agent to use the phone browser for MCP dashboards.
- `POST /api/browse` publishes the standalone Serena dashboard URL into the same hub. `serena-dashboard.py` uses `CURSOR_PHONE_STATE` / `CURSOR_PHONE_PROJECT`, not `/root`.

Not injected into interactive user PTY (OAuth in a real browser). SSH ACP is unchanged.

Verified 2026-12-08: wrapper Popen .cmd exit 0; sitecustomize registers PhoneBrowser preferred; POST `/api/browser` 200; phone UI switched to Браузер with `http://127.0.0.1:24282/dashboard/index.html`. BROWSER/PYTHONPATH apply on the next Cursor CLI ACP process, not an already-running one.
