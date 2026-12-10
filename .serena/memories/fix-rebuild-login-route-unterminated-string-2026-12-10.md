# Rebuild FAIL: unterminated string in login route (2026-12-10)

## Cause
`web/app/api/setup/login/route.ts` had broken string/template literals: `\n\n` in SSE payloads and `send("…\n")` were written as real newlines → Turbopack `Unterminated string constant` / cascading `await` errors.

## Fix
Rewrote the file with helper `sseData()` and proper escaped newlines. `npm run build` OK. HOST started on :3000.
