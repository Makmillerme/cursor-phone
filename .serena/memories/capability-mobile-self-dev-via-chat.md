# Capability: фіксити/оновлювати Cursor Mobile через чат-агента (без Termux TUI)

Статус: **обдумано / заплановано** (імплементація процесу ще не ввімкнена)
Дата: 2026-12-08
Пов'язано: `mem:fix-editor-open-files-session`, `mem:fix-editor-rerender`, `mem:project-conclusions-2026-12-08`
Мета користувача: не лізти в Termux і не запускати Cursor CLI в TUI — правити додаток **через цей самий Mobile chat**.

---

## Проблема

Зараз агент за замовчуванням працює в **user workspace** (напр. `/root/Project/test cursor`).
Системне правило сесії: *не трактувати Mobile app sources як проєкт, якщо cwd/workspace не є цим додатком*.
Тому фікси UI (`/root/cursormobile`) із поточного sandbox **заблоковані політикою**, хоча фізично файли доступні на диску.

Користувач хоче closed-loop:
**описав баг у чаті → агент править код Mobile → UI оновлюється → перевірка тут же.**

---

## Що вже є в системі (факти)

- App root: `/root/cursormobile` (є `.git`, `.serena`, `web/` Next 16 app)
- Web UI: `/root/cursormobile/web` (dev server / `:3000`)
- Хелпери: `start-cursor`, `stop-cursor`, `start`, `stop` у `/root/.local/bin` і `cursormobile/bin`
- Serena вже може активувати проєкт за шляхом (окремо від user sandbox)
- Workspace picker Mobile уже вміє обрати локальну директорію

---

## Варіанти як це робити

### Варіант A — Workspace Switch (MVP, рекомендований зараз)

1. У Mobile: **Workspace → local `/root/cursormobile`** (або `/root/cursormobile/web`).
2. Новий чат / той самий агент отримує cwd = app → правило «можна правити Mobile» вмикається.
3. Активувати Serena на `/root/cursormobile`.
4. Агент править `web/components/*`, `web/lib/*`, i18n тощо.
5. Якщо крутиться `next dev` — HMR підхоплює; інакше `stop-cursor` + `start-cursor` (обережно: обриває сесію).
6. Після фіксу — можна повернути workspace на user-проєкт.

**Плюси:** майже нуль нової інфраструктури; чіткі межі; git diff у app repo.
**Мінуси:** треба свідомо перемкнути workspace; під час роботи «над додатком» Files/Terminal також в app tree.

### Варіант B — App-Dev Mode (середній термін)

Тогл у Settings: `Develop Cursor Mobile`.
- User workspace лишається для Files за замовчуванням.
- Агенту додається **allowlist write** на `/root/cursormobile/web` (+ узгоджені шляхи).
- У кожен prompt інжектиться прапорець: `APP_DEV=1`, `APP_ROOT=...`.
- Кнопки: Apply patch / Restart web / Open app diff.

**Плюси:** не треба кидати свій проєкт.
**Мінуси:** треба кодити політику в Mobile (prompt builder, FS guards, UX); ризик випадкових правок живого UI.

### Варіант C — Dual-root / secondary project (довший термін)

Два корені: `userWorkspace` + `appWorkspace`.
Chat tools отримують `target: user|app`.
Складніше в ACP/Serena/editor sessions.

---

## Рекомендований робочий процес (практика вже зараз)

**Phase 0 (сьогодні, без нового коду Mobile):**
1. Користувач перемикає workspace на `/root/cursormobile`.
2. Пише в чат: «реалізуй фікс X» (посилаючись на `mem:fix-*`).
3. Агент: Serena activate app → patch → перевірка typecheck/lint за потреби → коротко як перезапустити.
4. Якщо UI мертвий після рестарту — rollback через git у app repo.

**Phase 1 (покращення продукту):**
- Settings → «Розробка Cursor Mobile» (варіант B lite):
  - one-tap switch to app workspace
  - pin `/root/cursormobile` у workspace recents
  - safe restart web без повного kill agent host, якщо можливо
  - показ git status app у UI

**Phase 2:**
- Patch preview + Apply в Mobile
- Auto smoke: open editor/chat after restart
- Feature flags для ризикових UI-змін

---

## Безпека (обов'язково)

1. **Не правити live app**, доки workspace ≠ app **або** немає явного App-Dev дозволу.
2. Перед серією фіксів — `git status` / гілка `fix/...` у `/root/cursormobile`.
3. Не комітити секрети; не чіпати `~/.cursor/mcp.json` PAT у тих самих PR.
4. Рестарт `stop-cursor`/`start-cursor` попереджати: обриває поточний web/PTY UX.
5. Великі рефактори — через worktree/гілку, не в `main` навпростець.
6. Спеки фіксів лишаються в Serena user-проєкту **і** дублюються/переносяться в Serena app-проєкту після switch.

---

## Як це стикується з уже записаними фіксами

Коли self-dev увімкнено (workspace=app), пріоритет імплементації:
1. `mem:fix-editor-rerender`
2. `mem:fix-editor-open-files-session` (tabs + toolbar + session)
3. Дрібні UI: дубль «Агент», Enter/newline, effort UX (з `mem:project-conclusions-2026-12-08`)

---

## Відкриті рішення (питання до користувача перед імплементацією процесу)

1. MVP зараз = просто **перемикати workspace на `/root/cursormobile`**, чи одразу робити тогл App-Dev у Settings?
2. Чи ок **HMR via next dev**, чи потрібен завжди production `next start` після build?
3. Чи вести окрему git-гілку `mobile-dev` для всіх агентських фіксів?
4. Чи копіювати Serena memories фіксів у app `.serena`, чи тримати лише в user sandbox як backlog?

---

## Acceptance для самої capability

- [ ] Користувач може ініціювати фікс Mobile **з чату**, без ручного TUI Cursor CLI в Termux.
- [ ] Є чіткий safe path (workspace switch або App-Dev).
- [ ] Зміни потрапляють у `/root/cursormobile` git-tree.
- [ ] Є зрозумілий restart/HMR шлях.
- [ ] Політика агента не блокує правки, коли workspace = app.

---

## Оновлення

Новіший канонічний план користувача (dual-lane HOST:3000 + DEV:3001 + promote): `mem:capability-dual-lane-dev-promote`.

## Нотатка агенту

Поки workspace = `/root/Project/test cursor` — **лише планувати/писати в Serena**, не патчити `/root/cursormobile`.
Коли користувач перемкне workspace на app або явно скаже «редагуй cursormobile» + підтвердить — тоді імплементувати фікси.
