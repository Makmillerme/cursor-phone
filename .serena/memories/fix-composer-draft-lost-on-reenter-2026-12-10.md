# Fix: composer draft empty after leave dir / close Cursor (2026-12-10)

## How it works
- Client-only `localStorage` key `cursor-mobile:composer-draft:<canonicalWorkspace>:<threadId>`
- `web/lib/composer-draft.ts` + aliases Project↔`/root/cursormobile`
- Survives leave folder, close tab, kill Cursor **if** written before unload (same origin)

## Why it still failed (despite earlier flush)
1. Re-enter workspace opened last thread via `fresh()` — **never called `readComposerDraft` / `openThread`**
2. `setDraft` used 250ms debounce — leave/kill before timer lost last keystrokes
3. Composer local `text` ignored parent restore while focused if local was empty
4. Race: early writes under workspace key `"default"` before `/api/workspace`

## Fix (source)
- `chat-model.tsx`: sync `writeComposerDraft` in `setDraft`; last-thread boot uses `openThread`
- `composer.tsx`: apply parent value when local text empty
- `composer-draft.ts`: migrate orphan `default` keys
- `phone-shell.tsx`: ChatProvider key prefers workspace path

## Needs
HOST `/promote` (or rebuild + `start cursor`) — source alone not enough for `:3000`.
