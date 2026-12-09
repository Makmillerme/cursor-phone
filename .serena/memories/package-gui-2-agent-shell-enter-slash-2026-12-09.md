# Пакет GUI #2 — done on disk (2026-12-09)

DEV лишається зупиненим; HOST :3000 без цих змін до `/promote` або DEV preview.

## 1. Хронологія agent shell / tools у чаті
**Причина:** `POST /api/chat` писав у phone jsonl лише `text/thought/steps` без `parts` → `partsFromLegacy` збирав thought→всі tools→весь text. `attachMessages` часто брав host sqlite (без parts/steps) і затирав phone.

**Fix:**
- `web/app/api/chat/route.ts` — у `publish` накопичує chronological `parts` через `appendText` / `appendThought` / `upsertTool`; `appendMessages` зберігає `parts`.
- `web/lib/threads.ts` `attachMessages` — якщо phone має assistant `parts`, бере phone (не host).
- `web/components/chat-model.tsx` `mergeReplay` — не замінює local з parts на remote без parts.

## 2. Enter = newline
`web/components/composer.tsx`: `enterKeyHint="enter"`; Enter більше не викликає `onSubmit` (send лише кнопкою `data-send`). Slash-меню: Enter без Shift обирає перший match.

## 3. Slash-меню mobile
Компактна панель: `max-h-[min(36dvh,11rem)]`, однорядкові рядки (`h-9`), без довгих description, до 40 matches, border/rounded.

## Verify
Після `start cursor` / DEV або `/promote`: багаторядковий Enter у composer; `/` — низький список; новий turn з Shell — tools між фрагментами text, не пачка зверху після reload.
