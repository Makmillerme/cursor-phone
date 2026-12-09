# Workspace: cursormobile додано користувачем

Дата: 2026-12-08 ~23:28

## Факт
Користувач через GUI додав/обрав `/root/Project/cursormobile` як workspace Cursor Mobile (потім повернувся на `test cursor`).

GUI log:
- 23:28:40 workspace: local `/root/Project/cursormobile`
- 23:28:48 cleared
- 23:28:52/53 back to `/root/Project/test cursor`

## Поточний стан
- Active chat workspace: `/root/Project/test cursor`
- Bind `/root/Project/cursormobile` -> `/root/cursormobile`: OK
- Host :3000 працює
- Dev :3001 ще не піднятий
- Promote ще не запускався

## Далі (коли скаже)
1. Перемкнути workspace на `/root/Project/cursormobile` для правок app
2. `start cursor dev` + Browser `:3001`
3. Після OK — `promote-cursor-gui`
