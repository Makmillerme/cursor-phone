# Fix: edit/resend no regen + long hang before thought (2026-12-10)

## Edit/resend
**UI:** After pencil→send (even unchanged), hydrate preferred richer host transcript over phone cut whenever `stored.length !== conversationCut.keepMessages`. New turns after resend broke equality → old assistant revived, regen looked like it never started.
- Fix: `attachMessages` — if `conversationCut` set, always use phone `stored`.

**ACP:** Truncate only dropped the pool then `acquire` did `session/load` of the same host session (full history including the answer). Model did not truly regenerate from that bubble.
- Fix: `markThreadSessionReset` + `acquire(..., fresh)` → `session/new`, keep phone thread id (`acpId` separate, no rekey). Seed prior phone turns into prompt text when `wasReset()`.
- Truncate route: dropSession + mark reset immediately (no 10s interrupt wait).
- Client: patch UI before truncate; if busy, abort + 2s fallback to applyEditAndRun.

## Hang / no thought for minutes
Cold `session/new` waits up to 180s while MCP (Serena etc.) binds. Live `agent -c` held session `da4e03e2` → Mobile forks to new session = long spinner with no thought chunks yet.
Advice: close TUI (`/quit`) before Mobile regen; first message after reset still pays MCP cold start.

Files: `web/lib/threads.ts`, `web/lib/agent-session.ts`, `web/app/api/chat/truncate/route.ts`, `web/app/api/chat/route.ts`, `web/components/chat-model.tsx`
HOST needs `/promote`.
