# Залишок правок (Serena ↔ ця гілка GUI) — 2026-12-09

Оновлено після promote «Модель» title + підтвердження Роздуми. Виконане з наших фіксів позначено DONE у відповідних `mem:fix-*` / `mem:verify-*`.

## Відкрито (ще не зроблене / часткове)

0. **Editor: tabs + session + FAB** — **DONE on disk** (`mem:impl-editor-tabs-fab-2026-12-09`); чекає HOST `/promote`. (Rerender polish частковий: CM keyed per tab + overlay load.)

1. **Multi-photo з Галереї Android** — часто приходить 1 файл (`accept=image/*`+multiple у WebView). Persist/hydrate вже OK. Потрібен окремий UX обхід (напр. Files/DocumentsUI для multi, або підказка).
   Джерело: `mem:investigate-multi-photo-bubble-2026-12-09`, `mem:fix-gallery-blackbar-composer-scroll-2026-12-09`.

2. **Topic bleed у довгих тредах** — агент домішує попередню тему в нову відповідь (не hydrate ghost). HTML-таблиці вже рендеряться. Мітигація: новий тред при великому контексті; глибший розділювач сесій — ні.
   Джерело: `mem:diagnose-stale-topic-bleed-raw-table-2026-12-09`.

3. **Реальні context tokens** — badge завжди видимий (fallback 200k / catalog), але `used` = heuristic chars/4 по text; немає live ACP/SDK `used_tokens`. Опційно: рахувати thought/tools; підключити справжні usage details.
   Джерело: `mem:investigate-context-tokens-thread-sheet-2026-12-09`.

4. **Resource usage visibility (GUI)** — спека MVP Settings/status: RAM/swap/disk + breakdown Web/Agent/Serena/MCP/DEV. Імплементація **не почата**.
   Джерело: `mem:capability-resource-usage-visibility`.

5. **`acp-cli-parity-gaps` застарів** — більшість пунктів уже в `mem:mobile-cli-parity-2026-12-08` (waves 4–5). Не трактувати gaps як todo-list без повторного аудиту.

## Не чіпати без окремого OK

- Auto-promote / rebuild без `/promote`
- Підйом DEV під час кодування (спочатку `start cursor dev stop`)

## Виконано в цій серії (короткий чеклист)

- [x] Прибрати Plan `usageHint`
- [x] Paperclip: Галерея + Файли (великі кнопки), без «Додати файл»
- [x] Чорна смуга / pinShell + scroll під composer
- [x] HTML tables у ChatRichText
- [x] Роздуми вгорі model sheet; spellcheck off
- [x] Catalog expand + fallback → Роздуми для Auto/Grok (HOST verify)
- [x] Прибрати верхній заголовок «Модель» (sr-only)
- [x] Plan spinner / sheet dismiss / photos persist / term keybar strip
- [x] ContextTokenBadge always-on + fallback max
