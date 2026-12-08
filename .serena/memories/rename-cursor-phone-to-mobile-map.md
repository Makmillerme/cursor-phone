Full rename map Cursor Phone → Cursor Mobile (read-only audit 2026-12-08). No edits yet.

Categories:
1) User-visible: i18n setup.kicker / settings.mcpPhoneName / mcpBuiltin "Phone"; settings-sheet fallback "Cursor Phone"; folder-pick PowerShell dialog; API/UA error strings; PHONE_RULES + phoneEnvBlock + MCP tool descriptions/results; layout description still "on your phone".
2) MCP id: PHONE_MCP_NAME="cursor-phone"; serverInfo in phone-mcp.ts + browser-mcp.mjs; webbrowser.register("cursor-phone"); PhoneBrowser class; ~/.cursor/mcp.json key via ensurePhoneMcp.
3) Env CURSOR_PHONE_*: API, NODE, STATE, PROJECT, HOME, WORKSPACE, ROOT, WEB, PTY_HOST, SHELL, PYTHON, HOST, PORT.
4) State dirs: ~/.cursor-phone (stateDir), /root/.cursor-phone, {workspace}/.cursor-phone-uploads, localStorage cursor-phone-storage.
5) postMessage: cursor-phone-browse|search|blocked (frame-path, frame route, browser-screen).
6) Package/repo: github.com/Makmillerme/cursor-phone; local D:\Project\myprog\cursorphone; Serena project_name cursor-phone; runtime path /root/cursor-phone; web/package.json name is only "web".
7) ACP clientInfo name cursor-phone (+ smoke cursor-phone-smoke); GitHub User-Agent cursor-phone.

Backward-compat must-reads: CURSOR_PHONE_* env aliases, ~/.cursor-phone state dir (or migrate), mcp.json server key cursor-phone, postMessage old types, localStorage key, .cursor-phone-uploads, webbrowser name.

Internal-only (safe rename, no disk BC): globalThis cursorPhone* hubs.

High risk: MCP rename breaks agent tool routing; state dir wipe loses settings/transcripts; postMessage mismatch breaks browser bridge.