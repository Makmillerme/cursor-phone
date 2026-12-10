# Impl: system Back in-app only (2026-12-10)

## Behavior
Системна «Назад» працює **всередині** додатку; з документа/Chrome не виходить.

Порядок на `popstate`:
1. Закрити відкритий Sheet/Dialog (close btn або Escape)
2. Handlers LIFO (`registerAppBackHandler`):
   - Shell: image preview → chat tab
   - PhoneShell: settings → pick←workspace → launcher←pick
3. Завжди `pushState` знову (ніколи не leave app)

## Files
- `web/lib/stay-in-app-back.ts`
- `web/components/phone-shell.tsx`

HOST: `/promote`.
