# Browser UI map (2026-12-08 explore)

## Render paths (`BrowserScreen` in `web/components/browser-screen.tsx`)
- `visit.kind === "home"`: empty copy (`browser.empty` / `browser.searchHint`), not iframe.
- `visit.kind === "search"`: `/api/search` list (loading Spinner / empty / hits).
- `visit.kind === "page"`:
  - YouTube watch → direct iframe `youtubeEmbed`.
  - YouTube catalog → native feed via `/api/youtube` (no iframe).
  - Else `useEmbed(url)` → `/api/embed` then:
    - `pending`: center Spinner (`flex min-h-0 flex-1 items-center justify-center bg-background`)
    - `direct`: iframe `src={visit.url}` + sandbox
    - `proxy`: iframe `src={framePath(visit.url)}` → `/api/frame/[...path]`

## Back
- Toolbar Button in `form.flex items-center gap-1 border-b...` with `ChevronLeftIcon`, `t("browser.back")` ("Назад").
- Handler: `back()` — decrements `page.index` in visit stack; disabled at index 0.

## Pull-to-refresh
- `pullRef` + `rememberPull` / `releasePull` (threshold 72px at scrollTop<=0) → `reloadRef.current()` → `reload()` bumps `page.stamp`.
- Wired on catalog + home/search scroll containers; proxy iframe injects touchstart/touchend on contentDocument in `onLoad`.

## Existing reload UI
- No toolbar Reload button.
- Challenge banner `browser.retry` ("Ще раз") calls `reload()`.
- Frame `blocked()` interstitial has `#retry` → `location.reload()` + postMessage `cursor-mobile-blocked`.

## Empty/slow/broken causes
- Home empty by design; embed pending spinner; search/feed loading or empty (`browser.nothing` / `browser.feedFail`).
- Bot challenge: `isChallenge` + `blocked()` + parent banner; open external needed.
- Proxy fail HTML via `fail()`; SPA path break historically fixed in `clientBootstrap` (`frame-path.ts`).

## Hub/API
- `web/lib/browser-hub.ts`: `publishBrowser` / `subscribeBrowser`
- `web/app/api/browser/route.ts`: POST publish, GET SSE
- `web/lib/browser-open.ts`: client subscribe → `onBrowserOpen` → `place()`