# Browser search (updated 2026-12-07)

## Reality
- Google HTML cannot be scraped server-side (JS-only shell). Google iframe embed=false.
- DuckDuckGo Lite often returns captcha.
- In-app browser is still HTML proxy / selective direct iframe — not full Chromium.

## Current search stack (`web/lib/web-search.ts`)
1. Google Custom Search if `GOOGLE_API_KEY` + `GOOGLE_CSE_ID`
2. Serper Google if `SERPER_API_KEY`
3. Bing HTML parse (default working path)
4. DuckDuckGo HTML fallback

UI shows source label + snippets. See `web/.env.example`.
