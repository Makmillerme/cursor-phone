# Phone browser notes

## Next.js 404 inside iframe
Heavy SPAs (Pinterest etc.) set `location` / `assign` to rooted paths like `/ideas/...`. Resolved against `localhost:3000` → Next 404 page (N badge).

Fix (2026-12-07): `clientBootstrap` in `frame-path.ts` patches `location.href|assign|replace`, proxies iframe src, capture-phase link clicks, form actions. Parent iframe onLoad recovers if document left `/api/frame/`.

## Request flood
`isBlockedProxyHost` blocks ads/analytics through proxy.

## Limits
Proxy still cannot run every site (bot walls, strict CSP, broken SPAs). Full Chromium/WebView is the long-term fix.
