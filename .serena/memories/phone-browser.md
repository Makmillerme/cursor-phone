# Phone browser, models, terminal (2026-12-07)

Models load from `/root/.grok/agent-host/models_cache.json` through `GET /api/catalog` when the chat mounts. Opening the model sheet does not call `POST /api/session`. Default is grok-4.7, effort high. Effort and Fast follow the selected model's variants.

Browser search and addresses render inside the tab via `GET /api/frame/[token]`. The iframe never points at the outside site, so Chrome is not opened. Queries go to `https://html.duckduckgo.com/html/`. Links and forms are rewritten back through the same route. A live check returned the DuckDuckGo results title for "cursor editor".

The terminal uses font size 15 and line height 1.45, and refits after `document.fonts.ready`, so glyphs are not clipped by a cell that was measured before JetBrains Mono loaded.

The page was rebuilt and next-server restarted (pid 17060) on http://127.0.0.1:3000.
