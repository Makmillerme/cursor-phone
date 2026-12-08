# PTY resize + clipboard paste

## Paste button
Clipboard API often denied in embedded browser while Ctrl+V works (native paste event).
Fix: `primePaste()` on pointerdown (start readText under user activation); on click await primed promise; fallback `pasteViaHelper` (focus xterm textarea + capture paste/clipboardData); if still empty soft `term.pasteHint` (Ctrl+V), not hard error toast.
Keybar: `onPastePrime`, no preventDefault on clipboard buttons / parent skips `[data-term-clipboard]`.

## Auto effort
Hidden in picker + composer gate for edit composers.