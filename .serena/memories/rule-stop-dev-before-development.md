# Правило: перед початком розробки зупиняємо DEV сервер

Статус: **обов'язкове**
Дата: 2026-12-09
Пов'язано: `mem:rule-no-auto-promote-wait-user-ok`, `mem:capability-dual-lane-dev-promote`, `mem:cli-ram-mcp-bloat-2026-12-08`, `mem:capability-resource-usage-visibility`

---

## Чому

DEV (`next dev` :3001) + HOST + agent + MCP їдять багато RAM. На Termux це вже валило сесію під час правок.

## Правило агенту

1. **Перед початком пакету правок / розробки** — спочатку:
   ```bash
   start cursor dev stop
   ```
   Переконатись: `start cursor status` показує «Dev preview зупинений».

2. Під час кодування тримати **лише HOST :3000** (чат), без DEV, щоб не валити Termux.

3. DEV піднімати **лише коли треба тестувати UI** (`start cursor dev` + Browser), коротко, потім знову `dev stop`.

4. Promote як і раніше — лише після явного OK / `/promote`.

5. Не тримати HOST+DEV+важкі MCP одночасно довше ніж потрібно для перевірки.
