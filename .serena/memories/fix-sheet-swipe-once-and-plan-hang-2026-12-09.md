# Sheet swipe once + Plan hang (2026-12-09)

## Sheet
- Після 1-го dismiss `closingRef`/`data-drag-dismiss` блокували наступні жести
- `isFromInteractive` (button/role=button) різав майже всю площу Settings

Fix `sheet.tsx`:
- Reset styles на `data-state=open` (MutationObserver)
- Drag з усієї площі; chrome-зона (handle/header/топ 72px) завжди dismiss
- Блокуємо лише input/textarea/select + close button
- releasePointerCapture; unlock якщо close не розмонтував

## Plan
- `Promise.all(usage, about)` — UI чекав повільний/завислий about (~або 10s+ usage)
Fix: usage first (12s abort) + cache sessionStorage; about у фоні; API usage timeout 12s, cwd fallback без workspace

На диску → `promote-cursor`.
