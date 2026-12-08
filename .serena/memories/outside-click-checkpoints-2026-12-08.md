# Outside-click edit + turn checkpoints (2026-12-08)

## Compact edit dismiss
- Removed Cancel/`onCancel` from `composer.tsx`.
- `chat-screen.tsx`: `pointerdown` capture → `cancelEdit` if outside `[data-edit-composer]` and not sheet/dialog portals.

## Checkpoints (Mobile Keep/Restore analog)
- Cursor Desktop Keep/Revert = IDE review of agent file edits; Restore Checkpoint / CLI `/rewind` = per-turn file snapshots (not Git). ACP has no rewind RPC.
- `web/lib/turn-checkpoints.ts` + `GET/POST /api/checkpoints`.
- Shadow dir: `stateDir/workspaces/.../checkpoints/{threadId}/{turnId}/`.
- `AgentSession.prompt({ turnId })`; `readTool` snapshots non-read/search paths (first sight; may race after write).
- Client sends `turnId: assistantId`; transcript stores `turnId`; `messageFrom` reuses it.
- UI: Restore on user bubble if next assistant id is in checkpoint list; Dialog confirm; toast; `cursor-mobile-files-restored` reloads editor.
- Limits: no shell/MCP undo; skip >2MB; new files marked missing → delete on restore.
