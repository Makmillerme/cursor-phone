# Fix: last-model beats ACP default (2026-12-10)

## Bug
Meta already had `lastModel: grok-4.6`, but GUI showed catalog/ACP default `grok-4.7` because:
1. `loadOptions` → `withSetup` seeded ACP currentValue into `config.model`
2. `applyCatalog` only forced prefs when LIVE or empty model → prefs ignored

## Fix (`web/components/chat-model.tsx`)
- `seedConfigFromPrefs` + stronger `resolvePrefModel` (modelNameKey aliases)
- `withSetup` seeds prefs before `pickerFromCatalog`; fallback `config.model || acpModel`
- catalog hydrate: `force = Boolean(prefs.model)` for all threads
- `loadOptions`: after withSetup, `applyCatalog(..., prefsRef, true)`
- boot sets `prefsRef` before `openThread`; hydrateActive seeds prefs when Thread.config empty

## Boundary
GUI SQLite SoT; CLI remains engine via ACP (does not read app.db).

## Needs
HOST `/promote` for client fix. No auto-promote.
