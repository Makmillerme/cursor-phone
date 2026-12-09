# Fix: shell/tools chronology in chat (2026-12-09)

## Symptom
Кусочки Shell / tool posts у чаті не з тим місцем таймлайну (після reload — усі tools перед текстом).

## Cause
Phone transcript без `parts`; legacy flatten; host hydrate без parts.

## Fix files
- `web/app/api/chat/route.ts` — persist chronological parts
- `web/lib/threads.ts` — prefer phone with parts
- `web/components/chat-model.tsx` — mergeReplay keeps local parts

See also `mem:package-gui-2-agent-shell-enter-slash-2026-12-09`.
