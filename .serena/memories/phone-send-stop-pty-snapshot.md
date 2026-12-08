# Send=Stop + live PTY snapshot (2026-12-08)

Composer: when `busy`, the send icon button is Stop (`SquareIcon` / `onStop`); when idle it is submit send. No second button. Queue while generating is no longer via that button (chips still exist).

Agent still used Serena on `~/.cursor/projects/*/terminals` (Desktop). Prompt now prefixes **authoritative ptySnapshots** (kind, title, id, last 1600 chars of output, ANSI stripped). Empty roster says tabs are empty — do not search the filesystem. MCP list_terminals/read_terminal remains for refresh. New thread still required for MCP; snapshot applies to the next message on any thread.
