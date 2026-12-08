# Repo + Android runtime options

## GitHub
https://github.com/Makmillerme/cursor-phone
Layout: `bin/` (Termux/start scripts), `web/` (Next.js + `pty-host.py` PTY bridge).

## Architecture today
Next UI + local PTY host; heavily Termux-oriented launchers in `bin/`.

## Android Ubuntu without Termux (2026)
Best pick for Cursor Mobile: **Andronix 10.1** — standalone app, Ubuntu 24.04/26.04, CLI-only or desktop, packs: `sudo andronix pack add node|python|db`, Postgres helper. No Termux needed on arm64 Android 8+.
Alternatives: UserLAnd (SSH/VNC), AnLinux (still Termux scripts), proot-distro (needs Termux).
Limits of all proot: no Docker/Snap/systemd; phantom process killer on Android 12+.

## Integration into Next
Cannot embed Ubuntu inside Next browser. Keep Next as UI; run Linux env separately; connect via existing PTY/SSH/WebSocket to localhost (same pattern as pty-host.py). Optional later: Capacitor wrapper.
