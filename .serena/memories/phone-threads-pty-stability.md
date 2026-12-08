# Threads + agent shell stability (2026-12-08)

## Bugs fixed
1. **New thread missing from list** — `createThread` only kept an in-memory ACP session until the first prompt (`rememberThread`). Sheet refetch saw an empty/old list.
   - Server: `touchThread(id)` writes `threads.json` + upserts list cache on create.
   - ACP rekey: `renameThread(from,to)` + `renameMessages`; client `renameCachedThread`.
   - Client: `upsertThread` on create so the sheet row appears immediately.
2. **Hydration** — 12s poll used `GET /api/threads` summaries (`messages: []`), so assistant text never merged from poll. Now poll also calls `hydrateActive()` (`GET ?id=`).
3. **Agent shell wipe** — closing the mirror tab deleted the slot / cleared `cursorPhoneAgentShellId`, so next Shell output started a blank tab. `ptyClose` no-ops for `command === "agent shell"`; Terminal UI hides the X on that tab.

## Still true
- Delete: tombstone-first + generation + client `forgetThread`.
- `rememberThread` upserts cache (no full `hasValue=false` wipe).
