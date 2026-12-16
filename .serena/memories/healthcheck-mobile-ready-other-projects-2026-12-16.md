# Healthcheck Cursor Mobile — 2026-12-16

## Verdict
Код і CLI в порядку для роботи над іншими проєктами через workspace picker, але **HOST GUI зараз зупинений** — MCP cursor-mobile і UI недоступні, поки не підняти `start cursor` / host :3000.

## Runtime (зараз)
- HOST :3000 — **STOPPED** (`start cursor status`: Сторінка (host) зупинена)
- DEV :3001 — STOPPED
- Agent serve :2419 — STOPPED (норма для GUI)
- App bind `/root/Project/cursormobile` — відсутній
- browser-mcp.mjs процес живий, але `list_terminals` → fetch failed (API 3000 down)
- Production build є (`web/.next/BUILD_ID` = JpiJfrQ-XAMcxHIwzHx5b), node_modules OK

## Auth / CLI
- `agent` login OK (unable to fetch user details, але Login successful)
- Version: 2026.12.15-99da7c2
- MCP: serena (project /root/cursormobile), sequential-thinking, github, filesystem (/root + /storage/emulated/0), cursor-mobile → 127.0.0.1:3000

## Workspace
- HOST active-workspace: `/root/cursormobile`
- DEV active-workspace: `/root/Project/test cursor`
- Існуючі workspace stores: Project/cursormobile, Project/test cursor, /root/cursormobile
- Під `/root/Project`: `cursormobile`, `test cursor`
- Android FS видний (`/storage/emulated/0`)

## Ready for other projects?
Так, **після старту HOST**: gate + browse вміють обрати локальний шлях; треди scoped per workspace. Не треба окремого деплою на кожен проєкт.

## Known non-blockers (залишок)
multi-photo gallery, topic bleed, heuristic tokens, resource usage UI — див. remaining-open-2026-12-09.

## Action for user
Підняти GUI: `start cursor` (або відповідний host start). Потім Files/Workspace → потрібний проєкт.
