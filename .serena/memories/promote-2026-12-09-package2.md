# Promote 2026-12-09 (package #2 + follow-ups)

## Статус
Promote **завершився** (сесія впала mid-run, але HOST уже новий).

- HOST `:3000` pid **29667**, http 200
- `web/.next/BUILD_ID` ~00:43:40 UTC
- DEV зупинений

## У білді
- Chronology parts / Enter=newline / compact slash menu
- Stick-scroll + Stop без beginEdit + last-model persist
- Plan/Usage UI harden + sheet drag без snap/re-render
- Slash pick → sticky command **tag** (текст `/name` прибирається з інпуту, лишаються args)
- Promote script: build + restart web + `open_page`

## Перевірити в UI
1. Settings → План: Pro+ / %
2. `/` → клік команди → amber tag, інпут порожній/args
3. Enter = новий рядок; Stop не відкриває edit
4. Sheet drag-dismiss без підстрибування
