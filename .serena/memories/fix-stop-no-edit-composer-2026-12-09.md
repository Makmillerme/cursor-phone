# Fix: Stop лише зупиняє генерацію (2026-12-09)

## Було
`handleStop` у `chat-screen.tsx` після `stop()` робив `beginEdit(lastUser)` — відкривав inline edit-composer на останньому user-повідомленні («перекидало» з основного composer).

## Стало
`handleStop` тільки викликає `stop()` — відповідь заморожується на поточному стані (`haltRef` + abort + cancel API).
