# Explore: composer slash + tags (2026-12-08, read-only)

## Slash menu gated at start
`web/components/composer.tsx`:
- `slash = value.startsWith("/") && !spaces/newlines`
- `token = /^\/([A-Za-z0-9_.:-]{1,64})(?=$|[\s\n])/` anchored at start
- `showMenu = value.startsWith("/") && (slash || hits.length > 1)`
- Pick replaces whole value with `/${name} ` — no caret/mid-token API
- `recognized` badge above textarea; send path in `chat-model.tsx` also only parses leading `/`

## Tag rendering
`web/lib/chat-rich-text.tsx` `InlineTag`:
- slash: amber Badge
- url/path: bordered sky pills + Link2/File icons (buttons)
- code: sky Badge
Same component for assistant (`ChatRichText`) and user (`ChatInlineText`) — no role/variant prop.

## Chip/token model today
NO rich inline token model in composer (plain Textarea string).
- Commands: string draft + `command: string | null` id + optional Badge UI
- Files: `ComposerPhoto[]` / `PreparedPhoto[]` OUTSIDE textarea (thumb or Badge+FileIcon); sent as images/PromptFile
- User bubble files: separate Badge list, not inline text tokens
