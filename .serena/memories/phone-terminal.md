# PTY HTTP chatter (2026-12-08)

Dev log flood of `POST /api/pty` while watching agent shell was xterm `ResizeObserver` + `fit()` posting `action:resize` on every reflow. Agent shell has `term: null`, so `ptyResize` was a no-op — wasted roundtrips. `GET /api/pty?output=1` is MCP `read_terminal` (OK, 2ms). `GET /api/threads` is 12s poll + hydrate `?id=` (~5ms), fine.

Fix in `TermPane`: skip resize POST for `readOnly` (agent tabs); skip if host size / rows/cols unchanged; debounce 280ms; ignore tiny/hidden panes.
