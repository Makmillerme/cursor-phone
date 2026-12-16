# Fix: `start cursor tui` → Cursor CLI (not --cloud) 2026-12-10

## Cause
After CLI update to Cursor `2026.12.10-878bda3`, `bin/start` still did `exec "$AGENT" -c`.
In Grok, `-c` meant chat TUI. In Cursor CLI, `-c` is short for deprecated `--cloud` → wrong mode / "все злетіло".
Also `~/.local/bin/start` had been replaced by a file copy (mtime 18:51) instead of symlink to repo.

## Fix
- `bin/start` `tui)` → check `-x $AGENT`, then `exec "$AGENT"` (no `-c`).
- Help line: «чат у терміналі (Cursor CLI)».
- Restored `~/.local/bin/start` → symlink `/root/cursormobile/bin/start` (Termux INNER uses this).

## Verify
- `bash -n bin/start` OK; agent version 2026.12.10-878bda3.
- User must restart TUI: exit current session, then `start cursor tui`.

## Related
- diagnose-cli-update-broke-2026-12-10
- fix-cli-check-update-grok-false-positive-2026-12-10
