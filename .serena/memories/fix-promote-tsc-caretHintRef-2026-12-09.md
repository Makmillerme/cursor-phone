# Fix: promote/rebuild failed TypeScript on caretHintRef (2026-12-09)

## Error
`components/composer-chips-field.tsx(205,25): error TS18048: 'caretHintRef' is possibly 'undefined'.`
`Failed to type check.` (Turbopack FS warnings are unrelated noise.)

## Cause
Optional `caretHintRef?` used as `caretHintRef.current = null` after `caretHintRef?.current`.

## Fix
`if (hinted != null && caretHintRef) caretHintRef.current = null;`
Verified `tsc --noEmit` + `npm run build` OK; started HOST :3000.
