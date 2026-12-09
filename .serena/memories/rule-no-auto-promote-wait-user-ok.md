# Правило агента: promote / rebuild лише після явного OK користувача

Статус: **обов'язкове правило сесії self-dev**
Дата: 2026-12-09
Пов'язано: `mem:setup-dual-lane-ready`, `mem:capability-dual-lane-dev-promote`, `mem:capability-mobile-self-dev-via-chat`

---

## Інструкція агенту (завжди)

1. **НЕ** запускати самостійно:
   - `start cursor promote`
   - `promote-cursor-gui`
   - `promote-cursor-gui-termux`
   - `npm run build` + рестарт HOST `:3000`
   - будь-який rebuild / ship основного GUI

2. Працюємо **лише в DEV**:
   - HOST `:3000` — стабільний чат (не ламати promote-ом без OK)
   - DEV `:3001` — прев'ю правок (HMR); сюди дивиться користувач для тестів

3. Цикл:
   - агент патчить код → зміни в DEV
   - користувач тестує в Browser/DEV
   - **оновлення (promote) тільки коли користувач явно скаже** (напр. «погоджую promote», «роби оновлення», «запускай promote-cursor-gui-termux»)

4. Без таких слів — навіть якщо фікс «готовий» і DEV зелений — **чекати**. Можна лише нагадати, що promote чекає OK.

5. `start cursor dev` / `dev stop` — ок за запитом на роботу з прев'ю; це **не** promote.

---

## Формулювання OK (приклади)

Вважати дозволом лише явне:
- «погоджую promote»
- «роби оновлення GUI»
- «запусти promote-cursor-gui-termux»
- «rebuild / ship зараз»

Не вважати дозволом:
- «супер», «ок», «далі», «запиши в Serena», «протестуй»

## Slash як OK (додано 2026-12-09)
Виклик у чаті **`/promote`** або **`/rebuild`** (з опційним delay) = явне погодження на promote. Деталі команди: `mem:slash-promote-rebuild-command`.
