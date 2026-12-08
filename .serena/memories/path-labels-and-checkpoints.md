# Path labels + Mobile checkpoints

## Path / URL chips
- Left-align + truncate (`text-left`, no Word-centering).
- Preferred shorten style (user 2026-12-08): `…/filename.ext` only — no drive/`parent` prefix.
- Implemented in `web/lib/chat-rich-text.tsx` `shortenPath()`; full path in `title`.

## Checkpoints
- Shadow store under `checkpointsRoot()`; snapshot on early tool status; workspace paths only.
- Client + server snapshot; restore on user bubble. Git rewind still deferred.