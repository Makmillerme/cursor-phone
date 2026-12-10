# Fix: launcher Sign in flicker (cache-first) 2026-12-10

## Cause
ProjectLauncher started with `info=null` and forced `GET /api/setup?fresh=1` on mount, focus, visibility, and pageshow. A slow or failed CLI probe painted «Увійти» even when the account was already logged in. Server `cli-status.refreshCli` already keeps the previous snap when `auth.probed` is false.

## Fix
- `web/lib/auth-cache.ts` — localStorage snapshot (`cursor-mobile:auth-cache`).
- `web/components/project-launcher.tsx` hydrates `info` from `readAuthCache` before the network. Mount and focus use cached `/api/setup` (no `?fresh=1`). `?fresh=1` stays only while login is in progress and after login SSE. A logged-out body with no email does not replace a known logged-in snapshot; successful bodies call `writeAuthCache`.
- `web/components/settings-sheet.tsx` logout calls `clearAuthCache` then writes a logged-out snapshot.

HOST still serves the previous build until `/promote`.
