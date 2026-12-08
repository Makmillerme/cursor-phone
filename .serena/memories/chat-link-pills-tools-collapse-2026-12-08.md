# Chat link pills + tools collapsed (2026-12-08)

## Sticky `http://127.0.0.1:24282/` button
Was `serverLinks()` in `assistant-message.tsx`: tool `urls` + `localServerUrls(text)` rendered as full-width outline Buttons under every assistant message (Serena/MCP dashboard often).

## Fix
- Inline clickable pills in `chat-rich-text.tsx` (Link2/File icons, sky style like Cursor).
- URL → `openInBrowser`; path → `cursor-mobile-open-file` (workspace-relative via `peekDir("").absolute`).
- Slash → amber; generic code → sky Badge.
- Footer links only if URL not already in message text; rendered as `ChatLinkPill`, not big Buttons.
- `ToolsBlock` default `open=false` (Досліджено collapsed); no auto-expand.
