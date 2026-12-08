# Chat UX / stop crash / tags / edit / diagnostics (2026-12-08)

## Stuck «Досліджує»
- Root: open tool statuses never finalized; `upsertTool` only updated last tools part.
- Fix: `finalizeToolParts` on stream finally (completed/cancelled), hydrate `messageFrom`, and `upsertTool` finds step.id in any tools part (`assistant-parts.ts`, `chat-model.tsx`).

## stop Failed to fetch
- `stop`/`sendNow` cancel fetch now `.catch(() => undefined)`.

## Tags
- Assistant/user transcript: plain sky text links (`chat-rich-text.tsx`), clickable url/path.
- Composer chips: muted pills with File/Terminal icons.

## Slash mid-text
- `activeSlashToken(value, caret)` in `composer.tsx`; menu from mid-prompt; Escape dismisses; skill/`onCommand` only when leading.

## Edit after stop
- Pencil on user bubbles; Stop opens compact Composer on last user.
- `editAndResend` truncates then `runPrompt`; if busy, abort + `pendingEditRef` in finally.

## Diagnostics
- `client-log.ts` ring + sessionStorage; POST `/api/diagnostics` → workspace `.cursor/mobile-errors.jsonl`.
- `TabErrorBoundary` around chat/terminal/browser/code; Settings → Diagnostics.
- No auto code patch from logger.
