# Fix: promote-cursor build failed — missing @tailwindcss/turbopack (2026-12-09)

## Symptom
Second `promote-cursor` failed after a successful one:
`Cannot find module '@tailwindcss/turbopack'` from `app/globals.css` / next.config turbopack CSS loader.
Also status showed `App workspace bind відсутній`.

Turbopack «Dynamic filesystem access» messages are warnings only, not the failure.

## Cause
`tailwindcss` and `@tailwindcss/turbopack` (devDeps 4.3.3) were gone from `web/node_modules` (empty `@tailwindcss` stub dir). Package.json still listed them.

## Fix
- Reinstalled `@tailwindcss/turbopack@4.3.3` + `tailwindcss@4.3.3`; `next build` OK.
- `bin/promote-cursor`: before `npm run build`, if those packages missing → `npm install`.
- Remounted Project bind + started HOST :3000.
