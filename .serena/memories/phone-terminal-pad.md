# Terminal text inset (2026-12-07)

The black terminal grid was flush with the tab bar because padding lived on the xterm host, and the canvas ignores that padding. The inset is now on the pane around the host: 12px left, right and top, plus a bottom safe-area. The host is flex-1, so FitAddon sizes the grid inside the padding. Background stays #000. Page pid 23747.
