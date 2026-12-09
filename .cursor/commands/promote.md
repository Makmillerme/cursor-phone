---
name: promote
description: Rebuild і рестарт основного Cursor Mobile GUI (HOST :3000). Явний OK користувача на promote.
argument-hint: "[delay_seconds]"
---

# /promote — оновлення Cursor Mobile GUI

Користувач викликав `/promote` у чаті. Це **явне погодження** на rebuild основного GUI (правило `rule-no-auto-promote-wait-user-ok` виконано цим слешем).

## Що зробити

1. Не перепитуй «чи точно promote?» — слеш уже є OK.
2. Аргумент команди (якщо є) = секунди затримки перед rebuild. Якщо аргументів немає — `10`.
3. Запусти з shell (не з HOST UI-чату як блокуючий краш сесії; краще окремий виклик):

```bash
promote-cursor-gui-termux <delay_seconds>
```

Або еквівалент:

```bash
/root/cursormobile/bin/promote-cursor-gui-termux <delay_seconds>
```

Скрипт сам: `start cursor dev stop` → `sleep` → `start cursor promote` (build + рестарт web `:3000` + знову відкрити Cursor Mobile у браузері; Termux/serve не вбивати).

4. Дочекайся завершення, перевір `start cursor status` і `curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/`.
5. Коротко звітуй українською: OK / fail + pid/url. DEV після цього буде зупинений (так задумано).

## Не робити

- Не чіпати повний `stop cursor` / wake-unlock / proot.
- Не запускати promote повторно без нового `/promote` або нового явного OK.
