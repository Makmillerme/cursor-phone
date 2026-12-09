# Fix: composer photo top-crop + tags in card + reply timing meta

Date: 2026-12-09

## Composer chrome
- Pending photos + slash command tags moved **inside** the non-compact input card (`rounded-2xl border …`) so they no longer sit on the shell black strip above the bubble.
- Thumb: `object-cover object-top` + thin `border border-border/70` (crop from top, not center).
- Sent user thumbs in chat-screen: same `object-top` + thin border on the button.
- Related prior: `mem:fix-composer-input-card-chrome-2026-12-09`, `mem:fix-plan-chrono-image-zoom-composer-strip-2026-12-09`.

## Reply timing meta (new feature)
- Under finished assistant replies show `{duration} · {time}` (uk: `45с · 21:15` / `1хв 12с · 21:15`).
- `Assistant` + `TranscriptMessage` optional `startedAt`/`endedAt` (epoch ms).
- Client: set `startedAt` when pending assistant is created; `endedAt` in runPrompt `finally`.
- Server jsonl: write both in `/api/chat` `appendMessages`; `readMessages` / `messageFrom` restore them.
- UI: `assistant-message.tsx` footer; i18n `chat.replyMeta`, `chat.durationSec`, `chat.durationMinSec`.

## Files
- `web/components/composer.tsx`
- `web/components/chat-screen.tsx`
- `web/components/chat-model.tsx`
- `web/components/assistant-message.tsx`
- `web/lib/chat-record.ts`
- `web/lib/transcript.ts`
- `web/lib/i18n.ts`
- `web/app/api/chat/route.ts`

## Promote
On disk; needs DEV `:3001` or explicit `/promote` for HOST.
