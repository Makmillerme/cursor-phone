Terminal scroll (2026-12-08): xterm 6 draws a VS Code slider on `.xterm-scrollable-element > .scrollbar` and reserves ~14px via `overviewRuler.width || 14` (0 is falsy so width:0 still becomes 14). Hide the slider with CSS (`display:none` on `.scrollbar` / `.slider`). Pass `overviewRuler: { width: 0.01 }` so FitAddon uses almost the full host width. `smoothScrollDuration: 120`.

Page scroll under the terminal came from the tab pane `overflow-x-hidden` (CSS computes overflow-y to auto). Terminal pane is `overflow-hidden`. Host is `overflow-hidden overscroll-none`. `[data-terminal] .xterm*` has `overscroll-behavior: none` and `touch-action: pan-y` (not on the whole terminal screen, so the tab strip can still pan horizontally).

Write/resize only `scrollToBottom` when `buffer.baseY === viewportY` so reading history is not yanked. Wheel is on the scrollable element, not the slider, so hiding the thumb still scrolls. Native viewport scrollbar stays `scrollbar-width: none`.
