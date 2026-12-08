# Explore: stuck Досліджує / stop Failed to fetch / edit UI (read-only 2026-03-08)

## 1) Stuck «Досліджує» spinner
- UI: `web/components/assistant-message.tsx` — `stepRunning` = status in {in_progress, pending, running}; `ToolsBlock` uses `steps.some(stepRunning)` for exploring vs explored.
- Status updates: SSE `tool` events in `chat-model.tsx` `runPrompt` → `upsertTool` (`web/lib/assistant-parts.ts`). Default new tool status `in_progress`.
- **Gap A:** `runPrompt` `finally` only sets `pending: false` + `busy: false`; does NOT force incomplete tool statuses to completed/cancelled.
- **Gap B:** `upsertTool` only mutates the *last* `tools` part. After thought/text is appended, a later tool update opens a *new* tools group; the previous group can keep `in_progress` forever → permanent «Досліджує».
- **Gap C:** Transcript (`chat/route.ts` appendMessages) persists Map statuses as-is; `messageFrom` sets `pending: false` but keeps step.status. Hydrate/`mergeReplay` can re-show stuck tools after reload/poll.
- ACP: `agent-session.readTool` passes through CLI status; if no final completed/cancelled, UI spins.

## 2) stop() / Failed to fetch
- `stop()` ~1113–1123: haltRef.add → abort AbortController → `void fetch("/api/chat/cancel")` **without .catch()** → unhandledRejection on network fail.
- Same pattern in `sendNow` ~1152.
- Cancel API awaits `interruptSession` which busy-waits up to **10s** then `finishPrompt()`.
- Abort on `/api/chat` also calls `interruptSession` (double cancel path).
- 12s poll: `hydrateActive` GET `/api/threads?id=` + `loadThreads(true)` GET `/api/threads`. Harmless for spinner unless mergeReplay replaces with transcript that has incomplete statuses; does not clear busy. Constant GETs during hang = poll still running while chat/cancel stuck waiting on ACP interrupt.

## 3) Edit / resend / regenerate
- **None** for chat messages. `chat-screen.tsx` user bubbles are static; no regenerate/resend/edit actions. File rename/editor only.

## Minimal fix ideas
1. On stream end/abort: map incomplete step statuses → cancelled (stop) or completed; sync both `steps` and all `parts` tools groups.
2. Fix `upsertTool` to search/update any tools part by step.id (or single tools bag).
3. `void fetch(...).catch(() => undefined)` on cancel; optional AbortSignal timeout.
4. On hydrate: coerce non-terminal tool statuses when message not pending/busy.
5. Edit/resend: new feature (not present).