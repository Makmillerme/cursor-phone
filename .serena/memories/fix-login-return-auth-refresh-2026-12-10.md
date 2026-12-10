# Fix: після login кнопка лишалась «Увійти в Cursor» (2026-12-10)

## Чому
1. Browser OAuth успішно писав `~/.grok/auth.json`, але `agent login` часто **не завершував** SSE → `refreshSetup` не біг.
2. `GET /api/setup` при stale `cli.loggedIn=false` віддавав кеш **одразу**, а `refreshCli` лише у фоні → UI не бачив вхід.
3. Повернення з Chrome у PWA не робило fresh auth probe.
4. Кнопка «Відкрити сторінку входу» була зайва (URL уже відкривається).

## Fix
- `startAgentLogin` → `{ done, stop }`; login SSE **політь** `agentAuthStatus` кожні 2с і stop+done коли logged in.
- `GET /api/setup`: якщо не loggedIn або `?fresh=1` — **await** `refreshCli(true)`.
- Launcher: прибрано openLogin link; poll під час `loginBusy`; sync на focus/visibility/pageshow; SSE auth одразу в `setInfo`.
- Синкнуто `~/.cursor-mobile/settings.json` з live `agent status` (loggedIn=true).

## UX note
Android не вміє auto-redirect з auth.cursor.com назад у PWA без deep link; після входу треба повернутись у вкладку додатку — тоді кнопка стане email.

Статус: на диску, Mobile був stopped; потрібен rebuild/promote + start для GUI.
