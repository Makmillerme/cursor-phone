# Фікс: при вході в проєкт відкривати останній активний тред (не створювати новий)

Статус: **заплановано** (спека; імплементація ще не почата)
Дата: 2026-12-08
Контекст: Cursor Mobile, workspace gate / boot чату
Пов'язано: `mem:phone-thread-lifecycle-2026-12-08`, `mem:phone-thread-create`, `mem:phone-tab-thread-hydrate`, `mem:thread-lifecycle-investigation-2026-12-08`, `mem:project-conclusions-2026-12-08`

---

## Проблема (as-is / очікувана поведінка користувача)

Коли користувач **заходить у папку проєкту** (обирає / перемикає workspace), система інколи **автоматично створює новий порожній тред**, навіть якщо в цьому workspace уже є наявні треди.

Очікування:
- якщо треди **є** → відкрити **останній активний** (останній used / найсвіжіший за `updatedAt` / збережений active id);
- **не** викликати `createThread` / `POST /api/session mode:new` лише через факт входу в проєкт;
- новий тред — лише явною дією користувача («Новий тред»).

---

## Цільова поведінка (to-be)

### При вході / switch workspace / boot чату для workspace

1. `loadThreads` для поточного workspace root.
2. Якщо `threads.length > 0`:
   - відновити **last active thread id** для цього workspace (персистентний ключ);
   - якщо id валідний і тред ще в списку → `openThread(id)` + `hydrateActive()`;
   - інакше → відкрити найсвіжіший за `updatedAt` (fallback) + hydrate;
   - **не** створювати новий тред.
3. Якщо `threads.length === 0`:
   - тоді дозволено створити перший тред (або показати empty state з CTA «Новий тред» — продуктово уточнити; дефолт: один auto-create лише для порожнього workspace).

### Що зберігати per workspace

- `lastActiveThreadId` (або еквівалент у thread-list-cache / active-workspace state)
- оновлювати при: `openThread`, успішному send у треді, явному choose з thread-sheet
- інвалідовувати при: delete цього id → перейти на next latest, не spawn new без потреби

---

## Технічні орієнтири (код)

Ймовірні місця:
- `web/components/chat-model.tsx` — boot `loadThreads` / open latest
- `web/components/workspace-gate.tsx` / workspace switch handlers
- `web/lib/threads.ts` — list/cache; можливо persist lastActive
- `web/components/thread-sheet.tsx` — New thread лише за кліком
- `web/lib/grok-session.ts` / `createThread` — не з boot path

Уже згадувалось у lifecycle: *Boot: after loadThreads open latest + hydrateActive()* — перевірити, чи реально виконується, чи десь поруч лишився auto-`createThread` на empty active / gate enter.

Вартість create (див. `mem:phone-thread-create`): cold-start agent ~секунди + MCP — зайвий auto-create дорогий і псує UX.

---

## Acceptance

- [ ] Вхід у workspace з ≥1 тредом **ніколи** не створює новий тред сам.
- [ ] Відкривається last active; якщо його видалили — найсвіжіший наявний.
- [ ] Порожній workspace: або один перший тред, або empty + явний create (узгодити, але без «спаму» нових при кожному re-enter).
- [ ] Повторний вхід у той самий проєкт відновлює той самий last active id.
- [ ] Явна кнопка «Новий тред» працює як раніше.

---

## Нотатка агенту

Не імплементувати, доки користувач явно не попросить правити app у workspace `cursormobile`. Цей файл — продуктова спека фіксу.
