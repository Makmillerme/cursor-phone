# DB persistence SoT (2026-12-10)

## Done
- Reverted HOST hot-patch in `.next/static/chunks/11mqrfhxngsts.js`: open ternary false-arm back to `tail=40` (was both arms `full=1`).
- Prisma migration `20261210143500_thread_mode_config`: `Thread.modeId` default `agent`, `Thread.config` JSON default `{}`.
- `chat-db.ts`: payload always stores assistant `parts[]`; user `images`/`files` default `[]`; `dbGetThread`/`dbListThreads` return modeId+config; `dbTouchThread` accepts prefs; Meta helpers + `dbRead/WriteWorkspacePrefs`.
- API `GET|PUT /api/workspace-prefs` (+ optional per-thread modeId/config via threadId).
- Client `web/lib/workspace-prefs.ts`: LS cache + debounced DB sync; `hydrateWorkspacePrefs` on boot/catalog.
- `chat-model.tsx`: setMode/setConfig/last-thread → DB; hydrateActive restores modeId/config from thread API; flush prefs on pagehide.
- `composer-draft.ts`: hydrate prefers DB text over LS; empty DB seeds from LS.
- `tsc --noEmit` clean; migrate deploy applied on `app.db`.

## Smoke
- Thread `0ef63412`: 173 msgs, tail 40 + hasMore; recent assistants have parts (9–15).
- Meta lastThread + Thread mode/config write/read OK.

## Not done here
- No HOST `/promote` (needs user OK). New API + client prefs need promote/rebuild to go live beyond the chunk hot-patch.
