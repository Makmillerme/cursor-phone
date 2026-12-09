# Пакет GUI #1 — статус після Termux crash (2026-12-09)

## Follow-ups (пакет #2+/fixes 2026-12-09)
- Stop без beginEdit; stick-scroll hardened; last-model localStorage; promote → open_page

## Зроблено в коді (HOST :3000 підхопить після refresh / promote пізніше)
- Settings plan/usage UI + `POST /api/agent-tools` action `usage`
- Bottom sheets: rounded top + drag-to-dismiss handle (`ui/sheet.tsx`)
- Chat stick-to-bottom + кнопка «Вниз»; не форсити stick при поверненні на Chat
- Threads: при вході в workspace з наявними тредами відкриває last active / latest, create лише якщо порожньо
- Modes: dedupe дубль «Агент» (modeLabel + withVirtualModes + composerModes)
- Composer keyboard dismiss fix
- Slash `/promote` `/rebuild`
- Правила: no auto-promote; stop DEV before development

## Правило зараз
DEV **зупинений** перед продовженням розробки. Не піднімати DEV поки не треба тест UI.
Promote — лише OK / `/promote`.
