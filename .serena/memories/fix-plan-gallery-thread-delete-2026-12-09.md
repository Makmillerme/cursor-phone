# Plan / галерея / delete modal (2026-12-09)

## План (Settings → План)
Симптом: лише `…` + кнопка «Відкрити план».
API вже ок (`usage` Pro+ %), UI зависав у busy/`…` без нормального loading.

Fix `settings-sheet.tsx` PlanAbout:
- AbortController 18s + `settings.usageTimeout`
- Spinner + `settings.usageLoading` замість голого `…`
- Не стирати вже завантажений usage при refresh/fail
- Refresh лишає текст «Оновити» + Spinner

## Скріпка (Додати файл)
Без `accept` Android відкривав лише файлове сховище.
Тепер dropdown: **Галерея** (`accept=image/*`) і **Файли** (будь-які).
`composer.tsx` + i18n `pickGallery` / `pickFiles`.

## Видалення треду
`window.confirm` → shadcn `Dialog` у `thread-sheet.tsx`.

На диску; HOST після `promote-cursor`.
