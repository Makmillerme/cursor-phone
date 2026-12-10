# User bubble Copy button (text + sent time)

## Request
Add Copy next to the pencil on user messages; clipboard = request text + send time. File-manager icon bootstrap fix deferred.

## Behavior
- User bubbles show CopyIcon then PencilIcon (ghost icon-xs).
- Clipboard payload: message text, blank line, localized datetime (`uk-UA` / `en-GB` day+month+year+hour+minute).
- If `startedAt` missing (old phone jsonl), copies text only; toast `chat.copyOk` / `chat.copyFail`.

## Persistence
- `UserMessage.startedAt?` and transcript user `startedAt?`.
- Set on send (`chat-model` optimistic + API `appendMessages` user row uses turn `startedAt`).
- Parsed in `transcript.ts`; host replay maps Timed.`at` → `startedAt` in `host-transcript.ts`.
- `messageFrom` maps user `startedAt` into UI messages.

## Files
- `web/components/chat-screen.tsx` — Copy UI + `formatSentAt`
- `web/components/chat-model.tsx` — type + send/poll timestamps
- `web/lib/chat-record.ts`, `transcript.ts`, `host-transcript.ts`
- `web/app/api/chat/route.ts` — persist user `startedAt`
- `web/lib/i18n.ts` — `chat.copy` / `chat.copyOk` / `chat.copyFail` (uk+en)

## Deploy
Source-only until user OK `/promote` (HOST :3000).
