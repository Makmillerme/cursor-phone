# Verify: CLI update + models/last-model + threads autoload (2026-12-10)

## CLI update
- **Code OK:** launcher/setup `checkUpdate` → POST `/api/setup` `check-update` → `checkAgentUpdate`; install stream → `tryAgentUpdate` (`agent update` then installer if newer).
- **Runtime FAIL / false positive on this host:**
  - `CURSOR_AGENT_BIN` / `/root/.local/bin/agent` → Grok `agent-host` 2.0.15 (unified).
  - Real Cursor CLI: `/root/.local/share/cursor-agent/versions/2026.12.04-3564be9/cursor-agent` (version matches install-page latest).
  - `check-update` returned `{ current: "grok 2.0.15…", latest: "2026.12.04-3564be9", available: true }` because `parseBuild` misses grok strings → compares apples/oranges.
  - Real binary `about`: Latest unavailable; note channel grok vs `cursor-agent update --channel cursor`.
- **Follow-up (not done):** resolve version from versions dir / `about` JSON; do not mark available when PATH agent is Grok channel without Cursor build id; optionally prefer real cursor-agent path for update.

## Models catalog autoload
- **OK:** GET `/api/catalog` 200 → 57 models / 424 variants from `models_cache.json` (+ CLI fallback).
- Client: `/api/catalog` with 3 retries; `applyCatalog` on threads.
- Cache fresh (~2026-12-10 00:16).

## Last model
- **OK in code:** `cursor-mobile:last-model:<workspace>` via `readLastModelPrefs` / `writeLastModelPrefs`; `setConfig` persists; catalog load restores when LIVE/empty model (`forcePrefs`).
- Cannot read browser localStorage from server; logic path verified.

## Threads autoload / last active
- **Implemented** (Serena/spec `fix-open-last-active-thread-on-workspace-enter` was stale «planned» — code has it).
- Keys: `cursor-mobile:last-thread:<workspace>`.
- Boot: `loadThreads` → preferred id || `rows[0]` (sorted newest) → hydrate; `createThread` only if empty + `autoNew` (launcher/picker sets `autoNew`).
- `openThread` / `createThread` / boot write last id.
- Runtime: GET `/api/threads` 200, 5 threads for cursormobile; store files present.

## Other smoke
- `/api/setup` ready, logged in `gerukmaks444@gmail.com`.
- `/api/workspace` → `/root/Project/cursormobile`.
- ACP process: `/root/.local/bin/agent acp` running.
