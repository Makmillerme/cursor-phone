# Pinch-zoom off + composer draft persist + typing perf

Date: 2026-12-09

## What
- Disable browser pinch-zoom on the Mobile shell.
- Persist unsent composer text per workspace+thread across crash/reload.
- Reduce chat typing jank (OnePlus / Android WebView) when drafting long prompts.

## Pinch-zoom
- `web/app/layout.tsx` viewport: `minimumScale/maximumScale: 1`, `userScalable: false`.
- `web/app/globals.css` html/body `touch-action: manipulation`.
- `web/components/phone-shell.tsx`: `gesturestart/change/end` preventDefault with proper cleanup; multi-touch `touchmove` also preventDefault (pinch).

## Draft persist
- `web/lib/composer-draft.ts`: localStorage key `cursor-mobile:composer-draft:<workspace>:<thread>`.
- `web/components/chat-model.tsx`: `setDraft` debounced write (~250ms), `wipeDraftPersist` on send/queue/edit-resend; restore on mount + `openThread` (including fresh/merge paths via `keepDraft`); sync `draftRef` so send works under `startTransition`.

## Typing / global perf
- Composer local `text` buffer (`web/components/composer.tsx`) so keystrokes do not wait on ChatScreen/context commit; external `value` sync skips stale deferred drafts while focused (still accepts clear/send).
- `setDraft` uses `startTransition` + `draftRef`.
- Memoized `ChatMessageList` + `memo(AssistantMessage)` with `data-chat-msg`.
- CSS: `[data-chat-msg] { content-visibility: auto }` and `[data-chat-scroll] { contain: layout paint style }`.

## Promote
On disk only until explicit `/promote`. DEV was stopped before edits.
