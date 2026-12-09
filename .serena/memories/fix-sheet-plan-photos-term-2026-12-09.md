# Sheet / Plan / Photos / Term pack (2026-12-09)

Plan file: `/root/.cursor/plans/sheet-plan-photos-term.plan.md`.

## Done on disk (need HOST promote)

1. **Plan spinner** — `PlanAbout/loadUsage` in `web/components/settings-sheet.tsx`: `Promise.race` fetch vs 10s timeout + AbortController; busy always cleared in `finally`; about fetch is non-blocking; timeout shows `settings.usageTimeout`.
2. **Sheet dismiss-once** — `web/components/ui/sheet.tsx`: `dismissingRef` + `resetDragStyles`; unlock after dismiss timer even if Radix content stays mounted closed; clear stale lock on open / pointerdown when open.
3. **Chat photos persist** — user `TranscriptMessage` has `images?`/`files?` (`web/lib/chat-record.ts`); `chat/route.ts` appends data-URL images + file names; `transcript.ts` reads them; `chat-model` `messageFrom`/`mergeReplay` keep local media; `threads.ts` `carryUserMedia` / `withImages` prefer phone jsonl with attachments. Old missing photos are unrecoverable.
4. **Term keybar** — `.term-keys` uses `pb-1.5 pt-1.5` (no safe-area double strip). `sendKey` calls `queueMicrotask(() => onKeyboard?.())` after up/down/left/right/home/end/pgup/pgdn so Android soft keyboard stays up.

## Verify
- DEV :3001 briefly raised for smoke; stop DEV after tests.
- Status: **DONE** — promoted to HOST.
