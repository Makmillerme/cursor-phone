# Фікс: VS Code–like editor tabs + floating FAB tools + open-files session

Статус: **реалізовано на диску** 2026-12-09 (`mem:impl-editor-tabs-fab-2026-12-09`). HOST потребує `/promote`.
Дата: 2026-12-08; FAB UX канон 2026-12-09; impl 2026-12-09
Контекст: Cursor Mobile (`/root/cursormobile`), UI редактора коду
Пов'язано: `mem:project-conclusions-2026-12-08`
Цільовий файл зараз: `web/components/editor-screen.tsx` (кнопки `editor.save` / `files.insert`, один `path`, CodeMirror)
Точка входу: `web/components/phone-shell.tsx` → `<EditorScreen path={editorPath} onInsert={insert} />`

---

## Проблема (as-is)

1. Редактор відкриває **один** файл за раз через `editorPath`.
2. У шапці фактично лише **Зберегти** та **Вставити в чат** — немає плаваючого кружечка з інструментами.
3. Немає панелі відкритих файлів (tabs / open editors), як у VS Code.
4. Немає Undo/Redo / Close / Revert / copy path тощо в зручному мобільному меню (FAB).
5. Немає **персистентної сесії відкритих файлів** прив'язаної до робочої директорії (workspace), з живою синхронізацією під дії користувача (open/close/rename/delete/switch workspace).

---

## Мета (to-be)

Зробити редактор ближчим до VS Code на мобільному:

### A. Панель відкритих файлів (Open Editors / Tabs)
- Горизонтальні (або компактні scrollable) вкладки відкритих файлів; дії — через FAB, не через товстий top toolbar.
- Активна вкладка підсвічена; dirty-стан `•` якщо є незбережені зміни.
- Дії по вкладці: activate, close (×), long-press/context: close others / close all / close saved / copy path / reveal in Files.
- Drag-reorder вкладок (nice-to-have, mobile-friendly пізніше).
- Якщо файлів багато — горизонтальний скрол + overflow меню «…».

### B. Плаваючий кружечок інструментів (FAB) — **канон UX**

Користувач (2026-12-09): не фіксована верхня смуга, а **перетягуваний кружечок**.

**Поведінка**
- Default: **правий нижній кут** екрана редактора (thumb-zone).
- Long-press / drag: можна **перемістити куди завгодно**, якщо перекриває код чи огляд.
- Позицію FAB персистити (global або per-workspace у editor-session).
- Короткий тап → компактне меню / bottom sheet з інструментами (не закривати огляд без потреби).
- Не дублювати велику top toolbar; стара «смуга кнопок зверху» — **не** цільовий UX.

**Меню FAB — MVP**
- **Зберегти** / Зберегти всі
- **Вставити в чат** — у **останній активний тред** підставляє лінк/attach на поточний файл **подібно до зображень** у composer (не лише сирий текст)
- **Undo / Redo** (явні пункти + CM history)
- Закрити файл / Закрити всі / Revert

**Меню FAB — далі (pro / overflow)**
- Copy path / relative path
- Reveal in Files
- Go to line, Find/Replace, Format
- Word wrap; Diff vs saved; attach as file якщо відрізняється від insert-link

Insert-in-chat має йти в **active thread** (той самий шлях що photos → composer tags), щоб файл з’явився в чаті як вкладення/лінк.

### C. Сесія відкритих файлів per workspace directory

**Ключ сесії:** абсолютний шлях робочої директорії (workspace root), напр. `/root/Project/test cursor`.

**Що зберігати:**
- список відкритих файлів (absolute або workspace-relative paths)
- активний файл
- порядок вкладок
- позиція FAB `{x,y}` (або corner + offset)
- опційно: cursor/scroll per file, dirty draft (обережно з розміром)
- timestamp останнього оновлення

**Де зберігати (пропозиція):**
- під Cursor Mobile state dir, напр. `~/.cursor/mobile/editor-sessions/<hash-of-workspace>.json`
  або існуючий `CURSOR_MOBILE_STATE` / phone state
- не в git репо користувача

**Динамічні оновлення (живе слідкування за діями користувача):**
- open file з Files → додати у сесію + activate
- close tab → прибрати з сесії
- save / dirty flag → оновити метадані
- rename/move файлу (GUI Files) → оновити path у сесії
- delete файлу → закрити вкладку + прибрати з сесії (з confirm якщо dirty)
- switch / clear workspace → зберегти попередню сесію, завантажити сесію нової директорії (або порожню)
- зовнішні зміни на disk (якщо є watch) → помітити conflict / reload prompt

**Restore:**
- при вході в Editor для workspace — відновити tabs + active
- якщо файл зник — м'яко прибрати / показати missing

---

## UX-вимоги (mobile)

- Tabs strip компактний; **дії — тільки через FAB**, без другої товстої смуги.
- FAB default bottom-right; drag away if occluding; persist position.
- Thumb-zone: Save / Insert / Undo-Redo в першому ешелоні меню FAB.
- Не дублювати VS Code desktop 1:1.
- i18n uk/en для всіх нових рядків у `web/lib/i18n.ts`.

---

## Технічний напрям (чорновик імплементації)

1. Новий стан: `EditorSession` / `OpenEditorTab[]` (path, dirty, viewState?).
2. Provider або lift state з `phone-shell` (зараз лише `editorPath`) → multi-file.
3. Persist layer: read/write JSON session keyed by workspace root; debounce writes.
4. `EditorScreen` рефактор: tabs strip + **draggable FAB** + menu/sheet + CodeMirror для active tab; buffer map path→doc.
5. Підписки на GUI/file events (rename/delete/workspace change) для sync сесії.
6. Undo/redo: Codemirror history + пункти FAB.
7. Insert-in-chat: той самий attach/link pipeline що photos → активний тред.

**Ймовірні файли:**
- `web/components/editor-screen.tsx`
- `web/components/phone-shell.tsx`
- новий `web/lib/editor-session.ts` (persist + API)
- `web/lib/i18n.ts`
- можливо API routes для read/write session, якщо persist на сервері phone backend

---

## Критерії готовності (acceptance)

- [ ] Можна відкрити ≥2 файли і перемикатись вкладками без втрати dirty-стану.
- [ ] Є tabs strip як open editors.
- [ ] FAB (default bottom-right, draggable, persisted): Save, Save All, Insert→active thread (як photos), Undo, Redo, Close, Revert (+ overflow).
- [ ] Після перезапуску app / повернення в той самий workspace tabs відновлюються.
- [ ] Зміна workspace міняє набір вкладок відповідно до збереженої сесії.
- [ ] Rename/delete/close синхронізують сесію без ручного refresh.
- [ ] uk/en рядки на місці; без регресу Save / Insert.

---

## D. Фікс перерендеру редактора коду

Статус: **заплановано**
Файл: `web/components/editor-screen.tsx`

### Симптоми / as-is ризики
- CodeMirror у **controlled** режимі: `value={value}` + `onChange={setValue}` → кожен символ йде через React state і знову в CM (зайві re-render / дьоргання каретки/фокусу на mobile).
- Під час `loading` весь редактор **розмонтовується** і показується лише `<Spinner />` → втрата інстансу CM при reload/path change.
- `useEffect` завантаження файлу залежить від `[path, t, reloadNonce]`: нестабільний/оновлюваний `t` з i18n може зайвий раз перезавантажувати документ.
- Немає розділення «disk load» vs «локальні правки»: будь-який reload легко затирає або смикає буфер.

### Мета
Прибрати зайві перерендери й зробити набір тексту плавним:
- Uncontrolled / `EditorView` update-friendly підхід (або `value` лише при зовнішньому load, не на кожен keystroke через повний remount).
- Не розмонтовувати CM на кожен loading — overlay spinner поверх, або тримати view alive.
- Прибрати `t` з deps ефекту load (або стабілізувати повідомлення помилок без залежності, що тригерить refetch).
- Memoize theme/extensions/basicSetup; уникати нових object/array identity без потреби.
- При multi-tab (див. секції A–C): буфер per-path у пам'яті, switch вкладки без повного destroy якщо можливо.
- Не скидати scroll/selection/history при батьківському re-render shell.

### Acceptance (rerender)
- [ ] Друкування в редакторі без видимого «блимання» / стрибків каретки.
- [ ] Reload/save не розмонтовує CM без потреби.
- [ ] Зміна locale/`t` не перечитує файл з диска.
- [ ] Перемикання вкладок зберігає dirty buffer без зайвого fetch, якщо вже в пам'яті.

---

## Поза скоупом (поки)

- Повноцінний multi-split editor (side-by-side) на телефоні.
- LSP diagnostics UI (окремий епік).
- Git blame / SCM у редакторі.

---

## Нотатка для агента

Не імплементувати, доки користувач явно не попросить і workspace/cwd не буде `cursormobile` (або не дасть окремий дозвіл правити Mobile app sources). Цей файл — продуктова/технічна спека фіксу.
