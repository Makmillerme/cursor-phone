# Чому є «звичайні» MCP і окремий cursor-mobile

Питання користувача 2026-12-16.

## Два ролі, не два продукти
1. **Звичайні MCP** (serena, github, filesystem, sequential-thinking…) — інструменти агента для **проєкту**: код, git, файли, думалка.
2. **Builtin `cursor-mobile`** (`browser-mcp.mjs`) — міст до **оболонки Mobile**: list/read/send_terminal, open_page. CLI керує UI телефона, не репозиторієм.

Пишеться в `~/.cursor/mcp.json` через `ensurePhoneMcp`; не видаляється з Settings.

## Legacy
Раніше id був `cursor-phone`. Зараз канон `cursor-mobile`; legacy ключ ensurePhoneMcp **видаляє** (дубль ~50–60MB RAM). Env лишає обидва: CURSOR_MOBILE_API + CURSOR_PHONE_API → той самий :3000.

## Не плутати з Grok
Паралельно `~/.grok/config.toml` [mcp_servers] — старий канал Grok CLI; GUI Settings крутить саме Cursor `mcp.json`.
