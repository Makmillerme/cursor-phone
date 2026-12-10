# Browser: drop Google search + home placeholder copy (2026-12-09)

- `web/lib/web-search.ts`: removed Google CSE + Serper; search is Bing → DuckDuckGo only. `searchProviderStatus` returns `{ bing, duckduckgo }`.
- `browser-screen.tsx`: `visit.kind === "home"` is a blank `bg-background` (no `browser.empty` / `browser.searchHint`). Source chip labels Bing/DuckDuckGo only.
- Removed i18n keys `browser.empty` and `browser.searchHint` (uk+en).

HOST needs `/promote`.
