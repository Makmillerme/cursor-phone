# Фікс UX: не автоскролити чат у кінець під час відповіді агента

Статус: **зроблено в коді** (2026-12-09)
Файл: `web/components/chat-screen.tsx`

## Поведінка
- Stick-to-bottom лише якщо користувач біля низу (`NEAR_BOTTOM_PX = 64`).
- `programmaticScrollRef` — onScroll ігнорує programmatic `scrollTop`.
- Під час touch (`touchingRef`) автоскрол вимкнено; після touchEnd — перемірка.
- ResizeObserver на **внутрішній** content, не на scroller; **без** visualViewport resize stick (клавіатура не кидає вниз).
- Кнопка «Вниз» коли stick вимкнено.
- Новий `activeId` знову прилипає до низу.

HOST підхопить після `/promote` або DEV preview.
