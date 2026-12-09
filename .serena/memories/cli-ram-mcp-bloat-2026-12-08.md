# CLI RAM / MCP bloat (2026-12-08)

## Snapshot (GUI down)
- Mem ~8.7Gi/14Gi used, swap ~3.1Gi; available ~6.1Gi after cache.
- Top RSS: agent-host ~334MB, Termux ~234MB, `agent -c` ~139MB, Serena ~104MB, github+filesystem via npx (~170–190MB each pair), sequential-thinking ~77MB, duplicate browser-mcp x2 ~58MB each.
- Node family ~605MB; full TUI+MCP stack ~1GB+ before Next.js.

## Why
- One agent-host daemon + TUI + every MCP cold-started for the session.
- `npx` keeps parent npm (~100MB) plus child node.
- Grok merges `~/.grok/config.toml` and `~/.cursor/mcp.json`.
- Stale `cursor-mobile` + `cursor-phone` in mcp.json still spawned two browser-mcp processes; removed from mcp.json (live procs die on agent restart).

## Optimize
1. One surface at a time: CLI xor Mobile GUI (never both + dual-lane next).
2. Drop idle MCP: github/filesystem when not needed; keep serena + sequential-thinking.
3. Prefer direct node/bin paths over `npx` wrappers.
4. Restart agent after MCP config trim so zombies exit.
5. Remount Project bind only when starting Mobile.
