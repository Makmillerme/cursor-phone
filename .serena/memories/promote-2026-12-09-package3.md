# Promote 2026-12-09 — package #3 + footer links

## Статус
**OK** після retry (перший promote впав на TS1501 `/s` у `chat-rich-text.tsx`).

- HOST `:3000` pid **15508**, http 200
- `web/.next/BUILD_ID` ~00:59 UTC, web.pid mtime ~01:00
- usage API: `partialFailure: null`, payg `disabled` (новий harden)
- DEV зупинений

## У білді
- Chronology / collapsed shell / «Вниз» над composer
- Command tag `w-fit`, photos horizontal scroll
- Markdown ** / headings (без `/s` flag — ES2017)
- Footer `serverLinks` прибрано
- Plan usage normalize

## Self-run команда (додано)
- Bin: `promote-cursor` → `/root/cursormobile/bin/promote-cursor` (+ `~/.local/bin`)
- Slash: `/promote-cursor` — агент шле команду в **user Terminal** через `send_terminal`, не блокує чат білдом
