# Embedded terminal

The web app already runs inside the Ubuntu proot started by `start cursor`. Termux is the Android host and cannot be embedded in the page.

The Термінал tab is not a shell. `app/api/terminal/route.ts` runs `bash --noprofile --norc -c` once and SIGKILLs it after 30 seconds. No stdin, no PTY, no interactive programs.

A real terminal of this Ubuntu is possible later: a browser terminal bound to one persistent login shell (PTY) owned by the Next server. That shell can install and update Ubuntu packages and the grok CLI. It does not reach Termux `pkg`, and it does not start the Electron Cursor IDE (no DISPLAY).