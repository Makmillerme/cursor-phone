# Frame reload loops (Pinterest)

Cause: SPA sees `location.pathname` as `/api/frame/https/...` and keeps redirecting; parent `onLoad` also reset `iframe.src` → infinite reloads.

Fix 2026-12-07:
- Removed parent auto-reload onLoad recovery
- Spoof `location.href/pathname/search/hash/host/origin` to the real site URL
- `assign/replace` no-op when target site URL unchanged; `navigating` guard
- Do not postMessage browse on every bootstrap (that remounted the iframe)
