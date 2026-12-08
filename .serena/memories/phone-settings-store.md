# Phone user settings storage

Phone UI settings are not in the repo. They live under `stateDir()` (`CURSOR_PHONE_STATE` or `~/.cursor-phone`).

On this Windows machine: `C:\\Users\\Makmiller\\.cursor-phone\\settings.json`.

Written by `POST /api/settings` (`web/app/api/settings/route.ts`). Fields: `hiddenModels` (ids off in Settings → Models), `compactComposer`, `locale`, `cli` `{version,email,loggedIn,at}`.

Same folder also holds `setup.json` (wizard), `integrations.json` (GitHub). Workspace target: `active-workspace.json` via `workspace-target.ts`.

Model catalog for the settings toggles comes from Cursor CLI cache `~/.cursor/models_cache.json`, not from settings.json.
