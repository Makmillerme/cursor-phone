# MCP push of 1cb8e35 via github.push_files

- git push HTTPS failed (no credentials; gh missing)
- github.push_files single payload ~612KB > host.mcp.call 128 KiB limit
- Split into 6 batches under ~110KB; include .serena memories + tracked .cursor rules/commands
- Skip runtime junk: .cursor/mobile-errors.jsonl, .cursor-mobile-uploads/
- Extra file to add: .serena/memories/git-commit-1cb8e35-2026-12-10.md
