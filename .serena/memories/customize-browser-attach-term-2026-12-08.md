# Customize + auto-browser + attach + term (2026-12-08)

## Auto browser
Removed stream-time `openInBrowser` from `chat-model.tsx` on `text` and `tool` events. Manual link buttons in `assistant-message.tsx` and intentional `&` cloud / `explicitPage` / MCP `/api/browser` SSE remain.

## Attachments
`MAX_ATTACHMENTS` and client cap raised **4 → 5** (`chat/route.ts`, `chat-model.tsx`, i18n `error.photos`).

## Terminal readability
`TermPane` xterm: `fontSize: 15`, `fontWeight: "400"`, `fontWeightBold: "600"`, `lineHeight: 1.4`, keep JetBrains Mono.

## `.cursor` Customize
- `/api/customize`: kinds `rules|commands|skills|scripts`; `op:create` for project rules/commands/skills; skills = `SKILL.md` folders; scripts list returns workspace-relative paths for Code open.
- `invalidateSlashCatalog()` on save/create (`slash-catalog.ts`).
- Settings `CustomizeFiles`: Rules/Commands/Skills/Scripts tabs, create+edit, hint text; scripts open via `cursor-mobile-open-file`.
