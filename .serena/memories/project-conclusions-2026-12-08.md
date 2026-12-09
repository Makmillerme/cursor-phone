# Повний висновок сесії (2026-12-08)

Проєкт Serena: `test cursor`
Шлях: `/root/Project/test cursor`
Сесія: Cursor Mobile environment (не розробка сирців додатку, якщо cwd не cursormobile).

Пов'язані нотатки (застарілі часткові): `mem:cursor-mobile-stability-2026-12-08`, `mem:cursor-mobile-ui-answers-2026-12-08`.

---

## 1. Що це за workspace

- Файли: лише `Test.txt`, `Cursor`.
- Немає `package.json`, `.git`, проєктного `.cursor`.
- Це sandbox / тестова папка, не buildable app.
- Serena project активовано як `test cursor`.

---

## 2. Стабільність середовища Cursor Mobile

### Вердикт
Середовище **стабільне**. Workspace-проєкт порожній sandbox.

### Перевірки
| Компонент | Статус |
|---|---|
| API `http://127.0.0.1:3000` | HTTP 200 (~10 ms), UI uk/dark |
| MCP cursor-mobile / cursor-phone | ready; `browser-mcp.mjs` процеси живі |
| MCP serena, sequential-thinking, filesystem, github | ready |
| GitHub MCP | smoke search OK |
| Filesystem MCP | allowed: `/root`, `/storage/emulated/0` |
| Runtime | Node 22.22.1, npm 9.2.0, git |
| Диск | ~38% |
| RAM | ~10/14 GiB used, ~4.3 GiB available |
| Terminal | agent shell running |
| FS R/W у workspace | OK |

### Шляхи середовища
- Cursor Mobile app (не workspace): `/root/cursormobile`
- Web package: Next 16.5.0, React 19.3.1, node-pty
- MCP script: `/root/cursormobile/web/scripts/browser-mcp.mjs`
- User MCP config: `~/.cursor/mcp.json`

### Ризики
1. **GitHub PAT у plaintext** у `~/.cursor/mcp.json` — ротувати, не тримати відкрито.
2. RAM під навантаженням (~10/14 GiB).
3. GUI історія: кілька `workspace: cleared` / reselect — ручні дії користувача, не падіння сервісів.
4. Дубль MCP `cursor-mobile` + `cursor-phone` з однаковим API `127.0.0.1:3000`.

---

## 3. UI: рівні міркування (reasoning effort)

- i18n ключі існують: `composer.effort*` (Низький/Середній/Високий/…).
- Код: `web/components/composer.tsx`.
- `effortAllowed = model !== "auto" && model !== "default"`.
- При **Auto** селектор **Роздуми** навмисно ховається.
- Щоб побачити: обрати конкретну модель, яка віддає config `reasoning_effort`.

---

## 4. UI: два дубльовані режими «Агент»

- Підтверджено скріном меню «Режим»: Агент, План, Дебаг, Мультизадача, Запитання, **Агент** (знову).
- Причина:
  - `modeLabel` у `chat-screen.tsx` мапить будь-який невідомий `mode.id` на `t("mode.agent")`.
  - `withVirtualModes` у `agent-session.ts` мержить ACP modes + FALLBACK; unknown id → sort index 99 → в кінець списку.
- Другий «Агент» — дубль ярлика зайвого mode id, не окремий режим.

---

## 5. UI: `127.0.0.1:3000` двічі в кінці відповіді

- Агент не додає навмисний футер.
- У звіті стабільності згадувався API host.
- Mobile (`local-url.ts` / `chat-rich-text.tsx` / `assistant-message.tsx`) лінкує localhost і може показувати pill-посилання внизу повідомлення.
- Дубль підсилюється тим, що cursor-mobile і cursor-phone б'ють в той самий API.

---

## 6. UI: Enter = відправка, не новий рядок

- By design у `composer.tsx`:
  - `enterKeyHint="send"`
  - Enter без Shift → `preventDefault` + `onSubmit()`
  - Shift+Enter → новий рядок
- На багатьох екранних клавіатурах Shift+Enter відсутній/незручний.

---

## 7. Форматування відповідей Cursor CLI / Mobile

- Рендер Markdown через `chat-rich-text`.
- Працюють: `#` заголовки, списки, `**жирний**`, інлайн-код, fenced code blocks.
- Уникати голих `127.0.0.1:порт` / `localhost` — клієнт лінкує.
- Таблиці на вузькому екрані часто ламаються → краще короткі списки.

---

## 8. Ключові файли Cursor Mobile (довідково, read-only)

- `web/components/composer.tsx` — effort, Enter, mode/model sheets
- `web/components/chat-screen.tsx` — `modeLabel`
- `web/lib/agent-session.ts` — `FALLBACK_MODES`, `VIRTUAL_HINTS`, `withVirtualModes`
- `web/lib/chat-rich-text.tsx` — markdown / linkify
- `web/lib/local-url.ts` — `localServerUrls`
- `web/components/assistant-message.tsx` — pills / server links
- `web/lib/i18n.ts` — uk/en рядки режимів і effort
- `~/.cursor/mcp.json` — MCP roster + секрети

---

## 9. Можливі фікси (ще не зроблені; лише якщо користувач попросить і cwd = cursormobile)

0. **Editor open-files + pro toolbar + session** — детальна спека: `mem:fix-editor-open-files-session`.
0b. **Editor rerender** — `mem:fix-editor-rerender` (також секція D у `mem:fix-editor-open-files-session`).
0c. **Self-dev Mobile via chat (без Termux TUI)** — `mem:capability-mobile-self-dev-via-chat`.
0d. **Dual-lane: dev preview → promote main GUI** — `mem:capability-dual-lane-dev-promote` (хід конем користувача).
0e. **Setup dual-lane готовий** — `mem:setup-dual-lane-ready` (bind + promote cmd; promote чекає OK).
0f. **Open last active thread on workspace enter** — `mem:fix-open-last-active-thread-on-workspace-enter` (не auto-create, якщо треди вже є).
0g. **Resource usage visibility (Mobile + agent)** — `mem:capability-resource-usage-visibility`.
0h. **Settings plan/usage UI (model limits)** — `mem:fix-settings-plan-usage-ui`.
0i. **Chat: no force-scroll during stream; free browse thinking/research** — `mem:fix-chat-no-force-scroll-during-stream`.
0j. **Agent rule: no auto promote/rebuild — wait user OK; work in DEV only** — `mem:rule-no-auto-promote-wait-user-ok`.
0k. **Slash /promote|/rebuild [delay] for GUI ship** — `mem:slash-promote-rebuild-command`.

1. Дедуп режимів / правильні підписи для unknown mode ids.
2. Показувати effort інакше при Auto (або підказку).
3. Мобільний Enter → newline (або окрема кнопка «новий рядок»).
4. Прибрати/не дублювати localhost pills; не світити PAT у mcp.json.
5. Ініціалізувати реальний app-проєкт у workspace, якщо потрібно.

---

## 10. Налаштування GUI (факти сесії)

- locale=uk, compact=false, yolo=true, sandbox=false, worktree=false
- Workspace: local `/root/Project/test cursor`

0l. **Stop DEV before development (RAM/Termux)** — `mem:rule-stop-dev-before-development`.
