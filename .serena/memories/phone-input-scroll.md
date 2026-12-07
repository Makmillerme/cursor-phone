# Chat input scrollbar and Serena activation (2026-12-07)

The chat textarea keeps overflow-y auto so a long draft still scrolls, but scrollbar-width none and the webkit scrollbar rule hide the scrollbar glyph. Page pid 29657.

Serena activation is not wired to the browser tab. POST /api/browse still starts scripts/serena-dashboard.py: SerenaAgent for /root/cursor-phone with the web dashboard on and open-on-launch off. The process stays up and writes its URL to /root/.cursor-phone/serena-dashboard.url. That dashboard is logs and tool state. It does not replace search. Grok already starts Serena as an MCP server when a chat session starts, from the project and user config, even when the phone passes an empty mcpServers list.
