# start cursor tui — стійкість до оновлень CLI + практичний режим (2026-12-16)

## Проблеми
1. Після update CLI ламалось: `-c` був --cloud; symlink/версії; sequential MCP бив у старий `.../versions/<old>/node`.
2. TUI "якийсь такий собі": `cli-config` мав `approvalMode=allowlist` (12 Shell), `display.mode=zen` → постійні approve, урізаний UI.
3. Legacy `cursor-phone` MCP дублював browser-mcp (~50MB).

## Зміни
### `bin/start`
- `resolve_agent` — бере найновіший `~/.local/share/cursor-agent/versions/*/cursor-agent`, лагодить symlinks `agent`/`cursor-agent`.
- `refresh_cli_side_effects` — прибирає `cursor-phone` з mcp.json, `CURSOR_PHONE_API` з env mobile, оновлює sequential node → поточна версія.
- `ensure_practical_cli_config` — `approvalMode=unrestricted`, `display.mode=standard`, `Shell(**)`/`Mcp(**)`, autoAcceptWebSearch.
- `tui)` → resolve + refresh + config, потім `exec "$AGENT" --force --approve-mcps --trust` (без `-c`).

### Код
- `cursor-mcp-config.ts` / `phone-browser-env.ts`: більше не пишуть `CURSOR_PHONE_*` (read-fallback лишився).
- prompt: без "legacy cursor-phone".
- Live `~/.cursor/mcp.json`: лише `cursor-mobile`; sequential node = 2026.12.15-99da7c2.

## Як користуватись
```
start cursor tui
```
Після будь-якого `agent update` — знову `start cursor tui` (підхопить нову версію).

## HOST promote
TS-зміни в web/ потребують `/promote` коли користувач захоче в Mobile GUI; TUI вже працює через bin/start без promote.
