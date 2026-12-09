# Fix: plan chronology + image zoom + composer strip

Date: 2026-12-09

## Plan card chronology
- `AcpPlanPrompt.afterMessageId` set from last thread message when CreatePlan/ACP plan opens.
- `ChatMessageList` renders `PlanPrompt` **after** the anchored message (Fragment), not after the whole list.
- New user/assistant messages appear below the plan card (desktop/CLI parity).
- Thread switch clears plan/ask/permission prompts.

## Image zoom + unsent preview
- `ImagePreviewDialog`: pinch, pan (when zoomed), wheel, double-tap, ± buttons (1×–4×).
- Composer pending photos: tap thumb/name → same modal via `onPreviewPhoto` (chat + edit composers).
- Files/chat/assistant already use the same dialog → zoom everywhere.

## Composer black strip
- Removed non-compact `border-t`.
- Form `bg-transparent`; photos/commands sit on transparent chrome.
- Textarea + toolbar wrapped in `rounded-2xl bg-background` only.
- Chat footer wrapper `bg-transparent` (was opaque `bg-background`).

## Related on disk (still need promote for HOST)
- Overview dup removed; UK `acp.build` = «Зібрати» (`fix-plan-card-no-overview-dup-i18n-2026-12-09`).

## Files
- `web/components/chat-model.tsx`
- `web/components/chat-screen.tsx`
- `web/components/composer.tsx`
- `web/components/image-preview-dialog.tsx`

## Promote
On disk; HOST needs `/promote` or temporary DEV `:3001`.
