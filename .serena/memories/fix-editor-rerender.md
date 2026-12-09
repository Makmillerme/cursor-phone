# Фікс: перерендер редактора коду

Статус: **заплановано**
Дата: 2026-12-08
Пов'язано: `mem:fix-editor-open-files-session` (секція D)
Файл: `web/components/editor-screen.tsx`

## Що виправити
Зайві re-render / дьоргання CodeMirror під час редагування та load.

## Ймовірні причини (код as-is)
1. Controlled `value` + `onChange={setValue}` на кожен символ.
2. Повне розмонтування CM → Spinner на `loading`.
3. `useEffect(..., [path, t, reloadNonce])` — `t` може тригерити зайвий refetch.
4. Немає стабільного per-file buffer при майбутніх tabs.

## Напрям фіксу
- Зовнішній `value` тільки для disk load / revert, не для кожного keystroke (або CM-first state).
- Overlay loading замість unmount.
- Прибрати `t` з deps load-effect.
- Memo theme/extensions; зберегти selection/scroll/history між батьківськими render.

## Acceptance
- Немає блимання при наборі.
- Locale change не перечитує файл.
- Save/reload не вбиває editor instance без потреби.

Не імплементувати, доки користувач явно не попросить правити Cursor Mobile sources.
