# Fix: check-update false positive (Grok vs Cursor) 2026-12-10

## Cause
`agent` PATH → Grok agent-host. `parseBuild` failed on grok version → compared raw string to Cursor `latest` → always `available: true`.

## Fix (`web/lib/agent-cli.ts`)
- `installedCursorBuild()` reads newest `~/.local/share/cursor-agent/versions/*/cursor-agent`.
- `checkAgentUpdate`: current = parseBuild(agent --version) ?? installed Cursor build; `available` only when both sides are Cursor builds and differ.
- `tryAgentUpdate`: after PATH agent update exit 0, re-check; if Cursor still outdated, continue to installer.

## Related
Supersedes `mem:error-cli-check-update-grok-false-positive-2026-12-10`. HOST needs `/promote`.
