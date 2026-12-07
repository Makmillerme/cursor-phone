# Phone UI

Threads come from `~/.grok/agent-host/sessions/*/meta.json` plus prompt history. That is the same store as the TUI. The open chat polls `/api/threads` every 3s and appends new user prompts. DELETE `/api/threads` removes a session directory unless that session is in `~/.grok/active_sessions.json` (the open TUI).

Terminal tabs are real ptys: `pty-host.py` plus `/api/pty`. Typing goes to xterm, not a separate field. Several tabs can stay open.

`grok agent serve` does not run on this build. The log says it needs the native build, while `grok agent stdio` works. Do not expect port 2419.

There is no `.cursor/rules`, no `.cursorrules`, no `AGENTS.md`, and no commands directory. MCP for both Cursor and Grok is serena plus sequential-thinking, in `~/.cursor/mcp.json` and `~/.grok/config.toml`. Memory is not switched off.

Rebuild with `NPM_CONFIG_CACHE=/root/.npm-cache npx next build` in `web/`, then restart `next start` on 127.0.0.1:3000.