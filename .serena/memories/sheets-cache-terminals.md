# Sheets speed + CLI cache + terminals (2026-12-08)

## Why account/settings felt slow
Account row (`SettingsSheet` trigger in ThreadSheet footer, email like gerukmaks444@gmail.com) and settings body waited on `GET /api/settings?cli=1` which spawned `agent status` (30s) + `agent --version` (20s). `GET /api/setup` did the same on every boot, then `PhoneShell.boot()` awaited workspace sequentially. Opening settings also fetched `/api/catalog` (`--list-models` 40s fallback) and `/api/integrations` together.

## Server CLI snapshot
`web/lib/cli-status.ts`: in-memory + `settings.json` `cli` field, 120s TTL, inflight coalesce, `peekCli` / `refreshCli` / `clearCli`.
- `GET /api/setup`: if cache exists return immediately and refresh in background; await CLI only on first boot with no disk snapshot. Skip CLI if agent bin missing. Logout calls `clearCli`.
- `GET /api/settings` (including `?cli=1`): always return disk/mem immediately; `?cli=1` only kicks `void refreshCli()`.

## Client SWR (`web/lib/sheet-data.ts`)
Threads 12s, dirs 8s, settings 15s, catalog 60s, github 20s. peek/subscribe/inflight. `prefetchSheets()` = threads + root dir + `loadSettings({cli:true})` (paints cache, background CLI).
Prefetch: PhoneShell after setup.ready, wizard→launcher, launcher→workspace, ThreadSheet open.

## Settings UI
- Account trigger is shadcn `Button` (ghost, white pill), not raw `<button>`.
- Paint `peekSettings()` immediately; subscribe for updates; poll 1.5s up to 12s only if email still empty.
- Catalog load only on Models tab; GitHub only on Integrations tab.
- i18n + chat hiddenModels share `loadSettings` (no extra blocking CLI).

## Other async
- `PhoneShell.boot()`: `Promise.all` setup + workspace.
- `readCatalog()`: 60s memory + inflight (file first, `--list-models` only on miss).
- `readSlashCatalog()`: 60s cache + inflight; builtins/skills/commands in parallel; files per dir via `Promise.all`.

## Agent shell mirror (same session)
`onAcpUpdate` → `mirrorShell`. Matches execute/Shell/Write-Host/echo/`rawInput.command`; remembers `toolCallId` so v2 `tool_call_update` / `tool_call_content_chunk` without kind still append. `terminal_output_chunk` base64. `handleUpdate` also accepts `tool_call_content_chunk`.

## Edit constraint
Serena `replace_content` / `replace_in_files` fail without LS. Use `create_text_file` overwrite. Do not leave `_patch_*.py`. Do not `npm run dev` unless asked.
