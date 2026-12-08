# Phone browser bot / Cloudflare challenge

## Problem
HTML frame proxy (`/api/frame`) uses Node `undici`. Many Cloudflare sites (stackoverflow, npmjs, pexels) return real `cf-mitigated: challenge` / "Just a moment..." to this TLS fingerprint. Headers/UA cannot bypass it.

## Behavior (2026-12-07)
- `isChallenge` only on HTML: `cf-mitigated` challenge, or 403/503 with challenge title / `challenge-platform` / `__cf_chl` markers. Removed broad body regex that false-positived normal pages.
- Non-HTML challenged assets → 204 (do not replace CSS/JS with the interstitial HTML).
- Soft handoff copy: "Потрібна перевірка браузера" + Відкрити зовні / Спробувати ще.
- Parent banner in `browser-screen.tsx` on `cursor-phone-blocked`.
- `/api/embed` does not cache XFO from CF challenge responses (avoids permanent proxy-only poison).

## Limitation
In-app proxy cannot solve interactive CF challenges. Real CF sites still need "Відкрити зовні". Sites without CF (GitHub, Bing, Cursor, example.com) open normally through the proxy.