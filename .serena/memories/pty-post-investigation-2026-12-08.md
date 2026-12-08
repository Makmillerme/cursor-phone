# POST /api/pty investigation (2026-12-08)

All browser POSTs originate from `terminal-screen.tsx` (+ MCP `send` in browser-mcp.mjs). No heartbeat POST.

Actions in `route.ts`: open, list, ensure-shell, send, input, resize, close.

Triggers: ensure-shell once on TerminalScreen mount; open/close on user actions; input batched ~64ms from xterm onData; resize debounced 280ms from ResizeObserver when user pane active+visible+!readOnly.

Server PTYs live in `globalThis.cursorPhonePtys` — survive page reload until dev server restart. Reload resets sawTerminal → TerminalScreen unmounted until user opens Terminal tab again; then ensure-shell + watch resume against existing server PTYs.

phone-shell: lazy mount via sawTerminal; hidden wrapper when not on terminal tab; visible prop gates stdin/resize/input.

Agent readOnly panes skip resize POST (fixed prior ResizeObserver flood). Inactive/hidden panes gate via activeRef.