---
name: promote-cursor
description: Надіслати в Terminal команду promote-cursor (stop → rebuild → start HOST :3000). Користувач виконує сам.
argument-hint: "[delay_seconds]"
---

# /promote-cursor — оновлення GUI з Terminal

Користувач сам ганяє rebuild у **своєму** Terminal (не в agent shell).

## Що робить `promote-cursor`

1. `stop cursor` — зупиняє активний Cursor Mobile
2. `npm run build` — ребілд
3. `start cursor` — знову піднімає і відкриває GUI
4. Друкує **Готово** + URL

## Що зробити агенту

1. Це **явний OK** на promote.
2. Аргумент = секунди паузи після stop (default `2`). `0` = без паузи.
3. MCP `cursor-mobile` → `send_terminal` у **user** Terminal:

```bash
promote-cursor
```

або `promote-cursor 0`. `submit: true`. **Не** чекай білд у цьому чаті.
4. Коротко українською: команда в Terminal — дивись прогрес там; в кінці буде «Готово».

## Де лежить

- Termux: `$PREFIX/bin/promote-cursor` → `bin/promote-cursor-termux`
- Ubuntu: `/root/cursormobile/bin/promote-cursor` (+ `~/.local/bin`)
