# Fix: Workspace Trust + чужі/дубль треди при ініціалізації проєктів (2026-12-16)

## Symptoms
- `Invalid request: Workspace Trust Required: /root/cursormobile is not trusted... --trust, --yolo, or -f`
- Треди дублюються / під чужі директорії (PiRacer показував треди cursormobile)

## Causes
1. **ACP без --trust**: `acp-host.ts` спавнив `agent acp` без global flags. TUI (`bin/start`) уже має `--force --approve-mcps --trust`.
2. **Legacy migrate у будь-який workspace**: `getWorkspaceTarget` / `setLocalWorkspace` завжди робили `migrateWorkspaceStateDir("/root/Project/cursormobile", ACTIVE)` → мердж тредів cursormobile у PiRacer тощо.
3. **Дані**: PiRacer `threads.json` + DB мали `0ef63412`/`7ae9467e` з host meta `workspacePaths: [/root/Project/cursormobile]`.

## Fixes (code)
- `web/lib/acp-host.ts`: spawn `agent --trust --approve-mcps [--force if yolo] acp` (local+ssh).
- `web/lib/workspace-target.ts`: `migrateLegacyCursorMobileStore(dest)` — migrate лише якщо dest === preferred `/root/cursormobile`.
- `web/app/api/workspace/route.ts`: `invalidateThreadList()` у `resetRuntimeForWorkspace`.

## Data repair (runtime)
- PiRacer store: прибрано foreign ids; cache cleared; live threads = 0 (лише soft-deleted empty).
- DB: `0ef63412` перенесено з PiRacer → cursormobile.

## Deploy
Потрібен **promote/rebuild HOST** — production `:3000` не підхопить TS без rebuild.
