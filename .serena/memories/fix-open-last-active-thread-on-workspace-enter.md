# Фікс: при вході в проєкт відкривати останній активний тред

Статус: **реалізовано** (verify 2026-12-10). Стара нотатка «заплановано» застаріла.

## Код
- `cursor-mobile:last-thread:<workspace>` у `chat-model.tsx`
- Boot: preferred || newest; без create якщо є треди
- `autoNew` лише empty + launcher/picker

Див. `mem:verify-cli-models-threads-autoload-2026-12-10`.
