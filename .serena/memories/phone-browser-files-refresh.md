# Browser routing + files refresh (2026-12-08)

## Why Serena/MCP opened OS browser
1. `sitecustomize.py` fell through to stock `webbrowser.open` when Phone POST failed → Chrome/Edge.
2. Serena MCP defaults to `web_dashboard_open_on_launch` / opens browser itself.

## Fix
- sitecustomize: for http(s) always try Phone API and **never** OS fallthrough; also patch `open_new` / `open_new_tab`.
- `ensurePhoneMcp` appends `--open-web-dashboard False` to Serena `start-mcp-server` in user+project mcp.json.
- `dashboard-watch.ts`: poll ports 24282/6274/6277 every 2s; first-up → `publishBrowser` + reveal Phone Browser tab. Started from ACP host + SSE `/api/browser`.
- `phoneBrowserEnv`: keeps BROWSER wrapper + `NO_OPEN_BROWSER=1`.

Needs new ACP/MCP process for env/args; port watcher works for already-running dashboards.

## Files sheet lag
`DIR_FRESH_MS` 8s + no poll while open → CLI-created files invisible. Now: force refresh on open, 2s poll while open, `DIR_FRESH_MS=2s`.
