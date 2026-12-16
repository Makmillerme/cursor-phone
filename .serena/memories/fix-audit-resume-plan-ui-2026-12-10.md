# Fix: audit remaining bugs (2026-12-10)

## Done on disk (HOST needs /promote)

1. **session/resume hard-fail** (`web/lib/agent-session.ts`)
   - Removed `session/resume` fallback after `session/load` fail.
   - Any load failure → `forked` + fall through to `session/new` (no toast Method not found).

2. **Plan UI** (`acp-prompts.tsx`, `chat-screen.tsx`)
   - Preview prefers `overview`, then plan; `min-w-0` + `overflow-wrap:anywhere` to stop left clip.
   - Sticky `TodosPanel` hidden while `planPrompt` open (todos stay on card only).
   - Sticky `[task]` panel hidden while plan open; filters completed/done/cancelled.

3. **Edit photo bytes** (`chat-screen.tsx`)
   - `hydrateEditPhoto`: data-URL parse mime; else fetch→blob→base64 before resend.

4. **Editor @ insert at caret** (`chat-model.tsx`, `composer.tsx`, `chat-screen.tsx`)
   - `draftCaretRef` + `setDraftCaret`; Composer `onCaret` wires it; `insert` pads token at caret.

tsc --noEmit clean. Do not auto-promote.
