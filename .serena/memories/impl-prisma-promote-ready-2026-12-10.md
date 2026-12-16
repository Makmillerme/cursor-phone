# Prisma store ready for promote (2026-12-10)

## Hardening
- `package.json`: `postinstall`/`prebuild` → `prisma generate` + `migrate deploy`; `prisma` moved to **dependencies**
- `bin/promote-cursor`: exports `DATABASE_URL=file:/root/.cursor-mobile/app.db` before build
- `rememberThread` → `dbTouchThread`; `removeMessages` → `dbClearMessages`; delete clears drafts
- Dual-write still on for jsonl backup

## Smoke
- migrate deploy: up to date
- tsc clean
- list/getThread/append OK (smoke append cleaned)

## User next
Promote HOST when ready — do not auto-promote.
