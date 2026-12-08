# Research: Keep/Revert/checkpoints vs Mobile ACP (2026-12-08)

## Cursor Desktop (native)
- **Keep / Undo (per file or hunk)**: review UI after agent edits; Keep accepts pending review, Undo restores pre-edit content for that scope. Edits often already on disk; Keep is adjudication, not first write.
- **Restore Checkpoint**: auto snapshot of modified files before significant agent changes / per prompt. Restore reverts **files only** (Cursor docs); does not remove chat messages. Local, separate from Git. Does not undo terminal/MCP/external side effects.
- Related Desktop: edit+resubmit earlier message can ask “Revert files to this message?” vs Keep Files.

## VS Code Copilot (adjacent, not Cursor-only)
- Working set Keep/Undo per change/file/all; Restore Checkpoint often also rolls conversation. Similar UX family; Cursor checkpoints are Cursor Agent product surface (also mirrored in Cursor CLI `/rewind`).

## Cursor CLI
- Interactive `/rewind` (aliases `/undo`/`/restore`): turn timeline, per-turn file diffs, optional conversation-only restore. On by default (changelog 2026.06). File rewind needs persisted checkpoint blob on disk; wiped containers break file restore.
- Not documented as an ACP JSON-RPC method.

## This repo (ACP host)
- Host: `web/lib/acp-host.ts` — `agent acp`; sessionParams `_meta.worktree` / sandbox / yolo.
- Session RPCs used: `session/new`, `session/load`, `session/resume`, `session/prompt`, `session/set_mode`, `session/set_config_option`. **No** checkpoint/rewind/restore/fork RPC.
- Diffs: `web/lib/agent-session.ts` `readTool` heuristically sets `event.diff` from tool blob (`diff --git`/`@@`); UI in `assistant-message.tsx` shows read-only `<pre>` + open Code — **no Keep/Revert**.
- Worktree toggle: settings → `~/.cursor/worktrees` (isolation, not per-turn undo).
- Memories: `acp-cli-parity-gaps` lists Diff review as gap; `cursor-cli-research` notes word-level diffs / no rewind API.
- No `docs/` folder; no shadow/checkpoint implementation in `web/`.

## Recommended Mobile restore approach
1. **Preferred long-term**: if Cursor adds ACP rewind/checkpoint methods, wire UI to them (parity with CLI `/rewind`).
2. **Practical near-term**: per-`session/prompt` shadow snapshot of files listed in subsequent write/edit `tool_call` locations (copy to state dir keyed by threadId+turnId); Restore Step restores those paths. Scope = agent file tools only (same limit as Desktop).
3. **Optional**: soft git commit-per-turn (`git commit --allow-empty` or WIP branch) for whole-tree rollback — heavier, pollutes history unless on a dedicated agent branch/worktree.
4. **Do not** rely on VS Code working-set Keep UX — Mobile is ACP/CLI client; agent writes go straight to workspace.
