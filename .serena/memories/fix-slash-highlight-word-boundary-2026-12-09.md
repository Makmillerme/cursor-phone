# Slash blue highlight: word boundary + selected leading command

Date: 2026-12-09

## Rule
- Mid-word forms like `undo/redo` must NOT highlight blue.
- Blue only when `/name` is a standalone selected leading command of the user bubble AND `name` exists in the slash catalog.
- Otherwise render as plain text.

## Implementation
- `web/lib/chat-rich-text.tsx` `INLINE_PATTERN`: lookbehind `(?<![\w./\\:-])` before `/token`.
- Slash branch highlights only if `slashNames.has(name)` and `match.index === 0`.
- `ChatInlineText` accepts `slashCommands` (catalog names); assistant `ChatRichText` passes none → no slash blue.
- `web/components/chat-screen.tsx` `ChatMessageList` passes `commands.map(c => c.name)`.

## Promote
On disk; HOST needs `/promote`.
