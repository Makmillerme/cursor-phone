# promote-cursor для Termux (2026-12-09)

Користувач: команда в Termux яка **stop cursor** → ребілд → знову **start cursor** і каже «Готово».

## Файли
- `/root/cursormobile/bin/promote-cursor` — Ubuntu logic
- `/root/cursormobile/bin/promote-cursor-termux` — bare Termux → proot-distro
- `$PREFIX/bin/promote-cursor` — копія termux-обгортки

Не плутати з `promote-cursor-gui-termux` (лише DEV stop + `start cursor promote`, без повного `stop cursor`).
