# UX pack: plan card, editor reveal, summarization, tokens, keyboard (2026-12-09)

## Plan like Desktop
- `cursor/create_plan` → preview save via `POST /api/chat/client` `kind: plan-preview` (writes `.cursor/plans/*.plan.md`, returns `relative`).
- Preloads editor with `cursor-mobile-open-file` `{ reveal: false }` so chat tab stays visible.
- In-chat `PlanPrompt` card: preview excerpt + **View Plan** / **Build** / Reject (no bottom sheet).
- View Plan: ensure saved + open file `reveal: true` (switches to Code tab).
- Build: accept ACP plan + `setMode("agent")` + preload editor without forcing tab.
- `phone-shell.openWorkspaceFile(path, { reveal })` — `reveal:false` only sets editorPath/sawCode.

## Why chat "disappeared" when editor opened
Exclusive tabs: Code sets chat pane to `invisible`. Plan flow no longer auto-reveals Code; only View Plan / Files open does.

## Summarization in chronology
- `AssistantPart` / `TranscriptPart` kind `notice` + `appendNotice` / `looksLikeSummarization`.
- Stream thought/text matching summarization patterns inserts notice; on done → `summarized`.
- `NoticeBlock` in `assistant-message.tsx` (amber banner).

## Context tokens in left sheet
- Beside Cursor wordmark: estimated used (chars/4 of message texts) / model `context` (`totalContextTokens`), e.g. `12k / 200k`.

## Composer keyboard
- While focused: only **grow** height; never `height:auto` (Android blur).
- Shrink/`auto` only when unfocused.

## Hang mitigation
- Debounced `pinShell` (50ms); no `focusin`→pin; sheet MutationObserver only pins when a sheet actually opens.

## Files
acp-prompts, chat-screen, chat-model, phone-shell, composer, thread-sheet, assistant-message, assistant-parts, chat-record, plan-files, chat/client/route, i18n.

Status: **DONE** on HOST. Sheet/Plan/photos/term pack also completed (`mem:fix-sheet-plan-photos-term-2026-12-09`).
