# Ресурси: видимість споживання Cursor Mobile + агент

Статус: **вимога / заплановано** (потрібен UI або status-канал; імплементація ще не почата)
Дата знімку: 2026-12-09 ~00:00 UTC
Контекст: Termux/proot Ubuntu, HOST GUI `:3000`, активний чат-агент + MCP
Пов'язано: `mem:cli-ram-mcp-bloat-2026-12-08`, `mem:capability-dual-lane-dev-promote`, `mem:project-conclusions-2026-12-08`

---

## Проблема

Немає зручного місця в Cursor Mobile, де видно **скільки ресурсів хаває весь стек**:
основне GUI + agent host / ACP + Serena + MCP + (опційно) DEV `:3001`.

Потрібно бачити це **разом з агентом** (не лише web.pid), бо основний тиск на RAM саме від agent-host + MCP + language servers.

---

## Знімок as-is (цей пристрій)

### Система
- RAM: **14 GiB** total; used ~**9.3 GiB**; available ~**5.5 GiB**; swap used ~**3.0 / 11 GiB**
- Disk `/`: ~**37%** (167G / 457G)
- Load: низький на момент знімку (uptime ~2 хв після рестарту сесії)

### Основні процеси (RSS, орієнтовно)
| Компонент | RSS |
|---|---|
| Grok agent-host (`xai-grok-agent-agent-host`) | ~**287 MiB** |
| `agent acp` | ~**100 MiB** |
| next-server HOST `:3000` (web.pid) | ~**145 MiB** |
| Serena MCP | ~**110 MiB** |
| Serena TypeScript LSP (кілька tsserver) | ~**260 MiB** сумарно |
| MCP filesystem (+ npx wrapper) | ~**80–165 MiB** |
| MCP github (+ npx wrapper) | ~**70–150 MiB** |
| MCP sequential-thinking | ~**68 MiB** |
| browser-mcp ×2 (`cursor-mobile` + `cursor-phone`) | ~**54 + 54 MiB** |
| **Орієнтовний SUM matched stack** | ~**1.2–1.4 GiB RSS** |

Примітки:
- DEV `:3001` на знімку **не** піднятий.
- Дубль `cursor-mobile`/`cursor-phone` = два однакові browser-mcp процеси.
- npx-обгортки інколи дублюють RSS у підрахунку — для UI треба group by tree/cgroup або pid files, не сирий grep.
- Цифри плавають під навантаженням чату/tools.

---

## Продуктова вимога (to-be)

Зробити видимість ресурсів **Cursor Mobile + ти (агент)** у продукті:

### MVP
1. Екран / рядок у **Settings** або **status sheet**: RAM used/available, swap, disk %.
2. Блок **Stack breakdown** (RSS):
   - Web HOST (`web.pid` / next-server)
   - Agent / ACP / agent-host
   - Serena (+ LSP, якщо доступно)
   - MCP roster (по серверах; злити дублікати mobile/phone)
   - DEV preview (якщо живий)
3. Оновлення раз на N секунд або по pull-to-refresh / кнопці Refresh.
4. Попередження, коли available RAM низький або swap росте (поріг налаштовуваний).

### Далі
- Історія/sparkline за сесію
- Кнопки: stop idle MCP, stop DEV, promote-safe hints
- `start cursor status` розширити тим самим breakdown у CLI
- Не світити секрети з env процесів

### Де в коді (орієнтир)
- API: новий `GET /api/runtime/resources` (або розширити існуючий status)
- UI: Settings / customize sheet / compact status chip у phone-shell
- CLI: `bin/start` → `cursor status` уже є — доповнити buckets
- State pids: `/root/.cursor-mobile/*.pid`, agent-host daemon sock

---

## Acceptance

- [ ] У GUI видно системний RAM/disk і сумарний stack Mobile+агент.
- [ ] Breakdown по Web / Agent / Serena / MCP (і Dev якщо є).
- [ ] Цифри оновлюються без рестарту app.
- [ ] `start cursor status` показує сумісний summary у терміналі.
- [ ] Немає подвійного врахування одного процесу в UI (group правильно).

---

## Нотатка агенту

Користувач хоче **бачити** споживання, не лише разовий звіт у чаті.
Поки лише спека + baseline знімок. Імплементувати UI/API після явного ОК на правки app.
