# Composer chips + scroll + Plan Build (2026-12-09)

## Done (DEV lane; HOST needs explicit /promote)
- **Plan Build**: `buildPlan` in `web/components/chat-model.tsx` switches to agent and `runPrompt`s `acp.buildPrompt*`; `acp-prompts` Build calls `onBuild` then `onDone` (no longer dismiss-only).
- **H-scroll**: `phone-shell` allows `[data-h-scroll]` and contenteditable overflow inside `.composer`; composer photo strip has `data-h-scroll touch-pan-x`.
- **Carousel**: user-bubble thumbs `h-24 w-auto object-top` + h-scroll in `chat-screen.tsx`.
- **Inline chips**: `web/components/composer-chips-field.tsx` + `web/lib/composer-tokens.ts` — contentEditable serializes `/cmd` (amber) and `@path` (blue basename); sticky `command` UI removed (`_command` prop kept for API compat); slash pick inserts at caret (multi mid-text); `caretHintRef` keeps caret after pick.
- **Rich text**: `@path` user-bubble label uses `basenameOf`; catalog `/cmd` highlights mid-message.
- **Send/API**: `findCatalogCommands` + route expands **all** skill-backed slash tokens via `skillPrompt`; remainder (incl. `@path`) appended so agent keeps file refs.

## Files
- web/components/composer.tsx
- web/components/composer-chips-field.tsx
- web/lib/composer-tokens.ts
- web/components/phone-shell.tsx
- web/components/chat-screen.tsx
- web/components/chat-model.tsx
- web/components/acp-prompts.tsx
- web/app/api/chat/route.ts
- web/lib/chat-rich-text.tsx
- web/lib/i18n.ts (acp.buildPrompt*)
