# Phone browser control

The phone agent can open the in-app browser. `~/.grok/config.toml` starts `[mcp_servers.phone-browser]`: `/usr/bin/node /root/cursor-phone/web/scripts/browser-mcp.mjs`. Its tool is `open_page` with an http(s) URL or host. The script POSTs to `http://127.0.0.1:3000/api/browser`. `GET /api/browser` is the SSE stream. `phone-shell` calls `openInBrowser(url, reveal)`, which loads the tab and, when reveal is true, switches to Браузер.

Session rules in `grok-session.ts` tell the model to call `open_page` when the user asks to open or search a page, and when a local server should be viewed. A user message that is only an address, or starts with відкрий/покажи/зайди/open/show/visit plus an address, opens immediately. Command-output localhost links stay quiet until the link or the tool is used.

Verified: a new grok session spawned `browser-mcp.mjs`, and POST plus SSE returned `https://example.com/`. Probe session ids were tombstoned. Refresh the phone. A chat started before this config does not have the tool until that grok process is new.
