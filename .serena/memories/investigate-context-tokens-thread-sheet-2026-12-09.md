# Investigate: context tokens in left thread sheet (2026-12-09)

## Verdict
**Wired but often hidden** — not missing, not Plan usage %.

## UI location
- `web/components/thread-sheet.tsx` header: `CursorWordmark` ("Cursor") + `ContextTokenBadge`
- i18n `threads.contextTokens` = `{used} / {max}` (uk+en in `web/lib/i18n.ts`)
- Prior UX note: Serena `ux-plan-card-editor-keyboard-tokens-2026-12-09`

## Symbols
- `formatTokens`, `estimateUsedTokens`, `ContextTokenBadge` in thread-sheet.tsx
- Hide gate: `if (!max || max <= 0) return null`
- max = `models.find(id)?.context ?? models[0]?.context`
- used = ceil(sum(message.text.length)/4) capped to max

## Data sources
- **max (capacity)**: `ChatModelInfo.context` from:
  1. `readCatalog` → `~/.grok/agent-host/models_cache.json` variant param `context` (e.g. `256k`) via `tokens()` in `model-catalog.ts`
  2. ACP `AgentSession.readModel` → `_meta.totalContextTokens` (`agent-session.ts`) — often absent → null
  3. CLI `--list-models` path always `context: null`
- **used**: client heuristic only (message texts). No SDK `ConversationTokenDetails.used_tokens`, no turn usage. Not Settings Plan `usedPercent`.

## Why users see nothing
- Selected model with null context → badge returns null.
- Local cache: 23/56 models lack context incl. **`default` (Auto)**, `composer-2.5`, many older ids. Auto → almost always hidden.
- Plan % lives only in Settings `PlanAbout` (`settings-sheet.tsx` + `/api/agent-tools` action `usage`) — wrong metric for this request.

## Concrete fix — status
1–3. **DONE** on HOST (`ContextTokenBadge`: fallback catalog context → 200k; always visible; SheetTitle layout).
4. **OPEN**: richer used estimate (thought/tools) + real ACP/SDK token window — see `mem:remaining-open-2026-12-09`.
5. Promote — **DONE**.

## Not in scope / separate
Composer capacity row still needs truthy `modelInfo.context` (catalog expand helps many families).
