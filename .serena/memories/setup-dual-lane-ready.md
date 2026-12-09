# Setup dual-lane ready

Bind `/root/Project/cursormobile` -> `/root/cursormobile` is active (mount --bind). Pins include Cursor Mobile (app). Pick in GUI: Files -> Project -> cursormobile. start cursor status/dev/promote call ensure_project_app_bind.

## Update 2026-12-09
- `start cursor dev` запущено: DEV http://127.0.0.1:3001 (окремий state `/root/.cursor-mobile-dev`).
- HOST лишився на :3000.
- Відкрито в Mobile Browser через `open_page`.

## Promote з Termux (2026-12-09)

Скрипти:
- `promote-cursor-gui` / `start cursor promote` — одразу build + restart HOST :3000 (не чіпає Termux/serve).
- `promote-cursor-gui-termux [delay_sec]` — **для сесії Termux**: `dev stop` → sleep (default 10) → promote.

Не запускати promote з HOST-чату під час живого rebuild UI; краще з Termux bash після закриття Browser/DEV.

## Правило (2026-12-09) — критично
Агент **сам promote/rebuild НЕ запускає**. Тільки DEV-режим для правок і тестів користувачем. Promote (`promote-cursor-gui` / `promote-cursor-gui-termux` / `start cursor promote`) — **виключно після явного погодження**. Деталі: `mem:rule-no-auto-promote-wait-user-ok`.

## Правило RAM (2026-12-09)
Перед початком розробки: `start cursor dev stop`. DEV лише для коротких тестів. Див. `mem:rule-stop-dev-before-development`.
