# Serena + UI reuse (2026-12-08)

## Serena activation
`.serena/project.yml` had `language_servers: []`, so `replace_content` / `replace_symbol_body` failed with "No language servers available" — that is Serena "falling off".

Now:
- `language_servers: [typescript]`
- `ls_workspace_folders: ["./web"]`
- `included_optional_tools: [restart_language_server]`

Reload the Serena MCP (toggle off/on or restart Cursor) so typescript LS actually starts. Then: `initial_instructions` → `activate_project` (session id from instructions). Until LS is up, overwrite via `create_text_file`. Do not leave `_*.py` in the repo.

## UI reuse
`.cursor/rules/`: `serena-edits.mdc` (Serena-only edits), `ui-reuse.mdc` (shadcn in `web/components/ui`). Launcher home rows are `Button variant="outline"` via `LauncherAction`.

Sheet close used `asChild`+Button so X did not set `open=false`; leftover overlay left `body { pointer-events: none }`. Close is `SheetPrimitive.Close` + `buttonVariants`. PhoneShell/SettingsSheet `removeProperty('pointer-events')` on close.
