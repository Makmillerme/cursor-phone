# Slash / bin: promote-cursor (Termux)

Статус: **готово** (2026-12-09)

## Команда для користувача (Termux)
```bash
promote-cursor      # stop → rebuild → start → «Готово»
promote-cursor 0    # без паузи після stop
```

Встановлено:
- Termux `$PREFIX/bin/promote-cursor` ← `bin/promote-cursor-termux` (proot → Ubuntu)
- Ubuntu `/root/cursormobile/bin/promote-cursor` (+ `~/.local/bin`)

## Flow
1. `stop cursor` (+ `dev stop`)
2. `npm run build` у `web/`
3. `start cursor` (підняти :3000 + відкрити)
4. Echo **Готово** + URL; Termux wrapper ще раз `termux-open-url`

## Slash
- `/promote-cursor` — агент лише `send_terminal` у user Terminal
- `/promote` / `/rebuild` — старий шлях (агент сам ганяє `promote-cursor-gui-termux`, web-only bounce без повного stop)

Файли команд: `~/.cursor/commands/promote-cursor.md`, app `.cursor/commands/`.
