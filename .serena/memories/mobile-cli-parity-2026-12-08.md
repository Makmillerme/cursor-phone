# Cursor Mobile CLI parity (2026-12-08)

Implemented plan waves 0–5 (no plan file edits). tsc clean after i18n duplicate fix + agent-cli null guards.

## Wave 0 — Terminal
- `shell-resolve.ts`: Windows UTF-8 bootstrap; `CURSOR_MOBILE_SHELL` ?? `CURSOR_PHONE_SHELL`.
- `pty-hub.ts`: `ptyUtf8Env`, openPty ≥80×24; agent PTY UTF-8 env.
- `terminal-screen.tsx`: cols 80, first resize immediate, focus, input toast, empty CTA, agent hint.

## Wave 1 — Fonts
- Source Sans 3 UI; JetBrains editor/xterm/code only; stripped mono from UI prose.

## Wave 2 — Rename + BC
- `mobile-env.ts`: env dual-read, state migrate `~/.cursor-phone`→`~/.cursor-mobile`, MCP `cursor-mobile`+legacy `cursor-phone`.
- postMessage `cursor-mobile-*` dual-read; localStorage dual; uploads `.cursor-mobile-uploads`; scripts/sitecustomize/serena-dashboard updated. Repo/GitHub rename deferred.

## Wave 3 — Identity
- PHONE_RULES: Mobile = Cursor CLI surface; `clientInfo.name: cursor-mobile`.

## Wave 4 — ACP
- ask_question / create_plan / update_todos / task / generate_image + permission UI when yolo off.
- `acp-prompts.tsx`, `/api/chat/client`, settings yoloMode.

## Wave 5 — CLI surfaces
- `/api/customize` rules/commands/AGENTS.md; `/api/agent-tools` about/sandbox/mcp-login.
- Settings customize toggles; Plan about; composer `&` cloud; diffs+images; Code tab open event; worktree/sandbox session meta.

## Verify
- User PTY UTF-8 + typing; chat; new ACP thread; MCP cursor-mobile; Serena on selected workspace. Dev server already running — may need refresh/restart for server modules.
