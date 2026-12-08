# Account trigger color

Thread-sheet account button (`SettingsSheet` trigger) is a ghost `Button` with `bg-white text-black`. Ghost still applied `hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50`, so hover/open flipped it off white.

Locked in `web/components/settings-sheet.tsx`: hover and `aria-expanded` (incl. dark) stay `bg-white text-black`.
