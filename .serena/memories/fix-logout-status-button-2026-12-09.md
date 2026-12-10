# Fix: logout + статус кнопки без зупинки Next.js (2026-12-09)

## Запит
Зупинити Cursor Mobile; кнопка «Вийти з акаунта» не працювала і не змінювалась від статусу; logout **не** має зупиняти Next.js.

## Причини
1. Кнопка в Settings → App завжди рендерила logout, без `loggedIn`.
2. `logout()` вважав успіхом будь-який HTTP 200, ігноруючи `ok` у JSON.
3. Після logout на launcher `ProjectLauncher` не remount/`refreshSetup` — UI лишався «увійшли».
4. `clearSettingsCache()` не емитив новий auth у підписників.
5. `agentLogout` не перевіряв статус після `agent logout`.

## Зміни
- `web/lib/agent-cli.ts` — `agentLogout` перевіряє `agentAuthStatus` до/після; already-logged-out → ok.
- `web/app/api/setup/route.ts` — logout чистить CLI-кеш лише після ok; повертає `{ok,auth}`; Next **не** чіпає.
- `web/lib/cli-status.ts` — `clearCli` ставить `loggedIn:false` з актуальним `at`.
- `web/components/settings-sheet.tsx` — busy + check `ok`; кнопка logout **або** «Увійти в Cursor»; `onSignIn`.
- `web/components/phone-shell.tsx` — `authTick` remount launcher; `handleLoggedOut`; `signInRequest`.
- `web/components/project-launcher.tsx` — `signInRequest` тригерить `loginAndOpenBrowser`.
- `web/app/api/setup/login/route.ts` — `refreshCli(true)` після login.

## Важливо
`DELETE /api/workspace` після logout скидає ACP/PTY/workspace, **не** `next-server`.

## Стан
Cursor Mobile зупинено (`stop cursor`). Код на диску; щоб побачити в GUI — потрібен rebuild/promote + `start cursor` (лише після OK користувача).
