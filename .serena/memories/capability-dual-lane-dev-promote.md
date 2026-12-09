# Хід конем: Dual-lane self-dev (dev preview у браузері → promote в основне GUI)

Статус: **ідея прийнята / спроєктовано** (чекає реалізації команд і workspace)
Дата: 2026-12-08
Автор ідеї: користувач
Пов'язано: `mem:capability-mobile-self-dev-via-chat`, `mem:fix-editor-*`, `mem:project-conclusions-2026-12-08`

---

## Суть ідеї (хід конем)

Не правити «самих себе» в одному процесі наосліп і не сидіти в Cursor CLI TUI для щоденних фіксів.

1. Через Cursor CLI TUI **один раз** додати `/root/cursormobile` (або `/root/cursormobile/web`) до робочих директорій / обрати як workspace у Mobile.
2. Підняти **dev-інстанс** додатку і тестувати його у **вбудованому браузері** Mobile (HMR).
3. Основний GUI (той, де живе чат з агентом) лишається стабільним.
4. Коли фікс ок — користувач каже агенту: виконай Termux/Ubuntu команду **promote/rebuild**, яка зробить `npm run build` і перезапустить **основне** GUI.
5. Сесія Termux/proot **не зникає** (фон + wake-lock) — після рестарту web продовжуємо роботу.

Це краще за «редагую той самий `next start :3000`, на якому висить мій чат».

---

## Поточна реальність (as-is)

- App root: `/root/cursormobile` (git + `.serena`)
- Основне GUI: `next start --hostname 127.0.0.1 --port 3000` після `npm run build`
- Оркестрація: `/root/.local/bin/start` / `cursormobile/bin/start`
  - `start cursor` — web + open
  - `stop cursor` — стоп
  - state: `/root/.cursor-mobile` (`web.pid`, `serve.pid`, logs)
  - agent serve bind: `127.0.0.1:2419`
- Зараз **немає** окремого first-class `start cursor dev` / `promote` у usage (треба додати).
- MCP `cursor-mobile`/`cursor-phone` → API `:3000` (основне GUI).

---

## Цільова архітектура: дві смуги

```
┌─────────────────────────────────────────────────────────┐
│ HOST (основне GUI)                                      │
│  next start :3000                                       │
│  chat agent + MCP + terminals                           │
│  CURSOR_MOBILE_STATE=/root/.cursor-mobile               │
│  workspace = /root/cursormobile  (після додавання)      │
└──────────────────────────┬──────────────────────────────┘
                           │ agent edits sources on disk
                           ▼
┌─────────────────────────────────────────────────────────┐
│ DEV PREVIEW (пісочниця UI)                              │
│  next dev :3001 (або CURSOR_MOBILE_DEV_PORT)            │
│  відкрито в Mobile Browser tab                          │
│  CURSOR_MOBILE_STATE=/root/.cursor-mobile-dev (окремо!) │
│  HMR після кожного сейву                                │
└──────────────────────────┬──────────────────────────────┘
                           │ promote when OK
                           ▼
              build → restart HOST web only
              (Termux/proot/grok serve лишаються живі)
```

### Чому окремий STATE для dev
Два інстанси з одним `/root/.cursor-mobile` можуть битись pid/url/session files.
Dev повинен писати в **окремий** state dir і за можливості не чіпати prod threads/pty.

### Чому не HMR прямо на :3000
Зламаний рендер/рантайм-помилка вбить чат, з якого агент якраз фіксить.
Host лишається «рятувальним кругом»; preview — для експериментів.

---

## Крок 0 — що робить користувач у TUI (разово)

1. `start cursor tui` (або agent CLI) — додати/обрати workspace `/root/cursormobile`.
2. У Mobile GUI переконатись, що ця директорія є в списку workspace / recents.
3. Для self-dev сесій: **Workspace = `/root/cursormobile`**, щоб агент мав право правити app sources (політика cwd=app).

Альтернатива пізніше: pin «Cursor Mobile (app)» у gate без TUI.

---

## Крок 1 — Dev lane (команди, які варто додати)

Пропозиція CLI (розширити `start`):

```bash
# підняти next dev на :3001, окремий state, лог у ~/.cursor-mobile-dev/
start cursor dev

# статус host + dev
start cursor status   # доповнити рядком про dev port/pid

# зупинити лише dev (не чіпати host :3000)
start cursor dev stop
```

Поведінка `start cursor dev`:
- `cd /root/cursormobile/web`
- `CURSOR_MOBILE_STATE=/root/.cursor-mobile-dev`
- `CURSOR_MOBILE_ROOT=/root/cursormobile`
- `nohup next dev --hostname 127.0.0.1 --port 3001`
- записати `dev.pid` / `dev.url`
- опційно: агент відкриває `http://127.0.0.1:3001` через `cursor-mobile open_page` (in-app browser), **не** system browser

Тест-цикл:
1. У HOST-чаті: «поправ editor tabs»
2. Агент патчить файли в `/root/cursormobile/web/...`
3. Користувач дивиться DEV у вкладці Browser
4. Ітеруємо, доки ок

---

## Крок 2 — Promote в основне GUI

Пропозиція:

```bash
start cursor promote
# alias ідеї: start cursor rebuild | start cursor ship
```

Алгоритм promote (критично — **не вбивати весь Termux**):
1. `cd web && npm run build` (з `NPM_CONFIG_CACHE=/root/.npm-cache`)
2. Якщо build fail → **не** зупиняти host web; показати лог
3. Якщо ok → stop **лише** host `next start` (web.pid), **не** чіпати grok `serve` на :2419, не `wake-unlock`, не kill proot
4. Start знову `next start :3000`
5. Dev lane може лишитись жити (або опційний flag `--stop-dev`)
6. Написати в url file / status

Важливо для користувача:
> «Сесія Termux нікуди не зникне» — так, якщо promote = **web-only bounce**, а не `stop cursor` повний і не вбивство proot-distro.

Агент у HOST-чаті після команди promote:
- може втратити web UI на 10–60с
- chat/agent host (grok serve / agent-host) має переживати
- після повернення UI — продовжити тред (transcripts у state)

---

## Ролі під час сесії

| Роль | Де | Порт | Режим |
|---|---|---|---|
| HOST chat | основний WebView/вкладка додатку | 3000 | `next start` (prod build) |
| DEV preview | вкладка Browser Mobile | 3001 | `next dev` (HMR) |
| Sources | workspace `/root/cursormobile` | — | git working tree |
| Termux | фон | — | wake-lock, proot Ubuntu |

Агент працює з HOST; очі користувача на DEV; promote оновлює HOST.

---

## Ризики і як їх зняти

1. **Shared state corruption** → окремий `CURSOR_MOBILE_STATE` для dev.
2. **Агент править prod sources, HMR у dev** — ок (один tree); перед promote — `git diff` / швидкий review.
3. **Build ламає HOST** → promote тільки після successful build; мати `git checkout` rollback.
4. **MCP/browser tools цілять :3000** → для preview явно `open_page http://127.0.0.1:3001`.
5. **Dev інстанс підніме власний agent/pty** → бажано preview-mode flag (UI-only) або миритися з ізольованим state.
6. **Повний `stop cursor`** випадково вб'є host під час dev → у docs/агенту: для ship лише `promote`, не `stop`.
7. **RAM** (уже ~10/14 GiB) → `next dev` + `next start` важкі; стежити, інколи зупиняти dev після promote.

---

## Мінімальний план імплементації

### A. Без коду (можна почати вручну)
- Додати workspace `/root/cursormobile` через TUI/gate.
- Вручну: `next dev -H 127.0.0.1 -p 3001` з окремим STATE.
- Promote вручну: `npm run build` + restart web pid (як у `start_web`).

### B. Код CLI (`bin/start`)
- `dev` / `dev stop` / `promote`
- status показує host+dev
- document у usage()

### C. UX Mobile (опційно)
- Кнопка «Open Dev Preview» → browser `:3001`
- Кнопка «Promote to main GUI» → виклик promote (або інструкція агенту)
- Pin workspace «Cursor Mobile sources»

### D. Serena
- При workspace=app: activate `/root/cursormobile`
- Backlog фіксів уже в user Serena; скопіювати/лінкнути в app `.serena` за бажанням

---

## Acceptance

- [ ] `/root/cursormobile` є у списку workspace Mobile.
- [ ] `start cursor dev` піднімає preview на :3001 з окремим state.
- [ ] HOST :3000 лишається живим під час правок.
- [ ] Зміни видно в in-app Browser (HMR).
- [ ] `start cursor promote` робить build + web-only restart; Termux/proot/agent serve живі.
- [ ] Після promote основне GUI показує нові фічі.
- [ ] Агент може вести цикл fix→preview→promote **без** щоденного TUI.

---

## Вердикт по ідеї

**Сильна ідея.** Це правильний «хід конем»: HOST як стабільна консоль агента, DEV як пісочниця в нашому браузері, promote як контрольований ship у основне GUI без смерті Termux-сесії.
Рекомендований MVP: workspace=app + `dev`/`promote` у `start` + open_page на :3001.

---

## Зроблено (setup)

Див. `mem:setup-dual-lane-ready`: bind `/root/Project/cursormobile`, memories скопійовано в app `.serena`, команди `start cursor dev|promote` і `promote-cursor-gui` додані.
Promote **не** запускався — чекає явного ОК.

## Нотатка агенту

Поки workspace = `/root/Project/test cursor` — не патчити app і не запускати promote без явної команди користувача.
Цей файл — канонічна схема dual-lane; оновлювати при появі реальних підкоманд `dev`/`promote`.
