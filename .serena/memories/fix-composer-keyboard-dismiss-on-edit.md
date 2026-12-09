# Фікс: клавіатура закривається при редагуванні/видаленні в composer

Статус: **виправлено** (2026-12-09)
Пов'язано: `mem:composer-paste-enter-send`, `mem:phone-input-scroll`

## Причина
1. `composer.tsx` `useLayoutEffect` на кожен `value` ставив `textarea.style.height = "0px"` перед виміром — на Android WebView це знімає focus і ховає клавіатуру (помітно при Backspace).
2. `phone-shell.tsx` `pin()` на кожен `visualViewport` resize міг blur-ити `.composer`, якщо sheet вважався open.

## Фікс
- Resize через `height: auto` + clamp, без обнулення.
- Blur composer лише при відкритті sheet (MutationObserver), не на кожен viewport resize.
