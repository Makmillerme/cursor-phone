# Terminal / sheet / image preview (2026-12-08)

- terminal-screen: removed agent-only banner with duplicate term.agentHint + «Відкрити термінал»; kept single per-tab agent hint; empty CTA only when no tabs.
- Fonts: file-sheet title/path/names/input → Source Sans + wrap-anywhere/break-all; browser tab titles sans; URL input still mono; xterm/editor still JetBrains.
- file-kinds.ts: isImagePath / imageMime.
- API GET /api/files?media=1 → raw image bytes (local + SSH via readRemoteMedia).
- ImagePreviewDialog in phone-shell; openWorkspaceFile routes images to dialog, text to Code tab.
- editor-screen: image paths show editor.imageHint instead of binary dead-end.
