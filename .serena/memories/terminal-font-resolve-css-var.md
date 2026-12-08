# Terminal font vs UI

- App UI (`body`): Source Sans 3 (`font-sans` / `--font-source`).
- Terminal + code editor: JetBrains Mono (`--font-jetbrains`) — intentional monospace for columns.
- Bug: xterm `fontFamily: "var(--font-jetbrains)..."` does not resolve on canvas → system monospace. Fixed by `getComputedStyle(...).getPropertyValue("--font-jetbrains")` then pass resolved family string to Terminal options (`terminal-screen.tsx`).
