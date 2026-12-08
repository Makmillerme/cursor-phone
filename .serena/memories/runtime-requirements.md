# Runtime requirements (Cursor Phone GUI)

## Reality check
Branded as Cursor Mobile, but agent backend is **Grok CLI** via `grok agent --always-approve --no-leader stdio` (`web/lib/grok-session.ts`). Paths are hardcoded under `/root/...` (Ubuntu-in-Termux layout).

## Required for full app
1. Linux userspace (Termux + Ubuntu proot, or Andronix, or WSL) with project at `/root/cursor-phone`
2. Node.js + `web/node_modules` + `next build` (production via `next start` on `127.0.0.1:3000`)
3. `grok` at `/root/.local/bin/grok`, logged in (`~/.grok/auth.json`)
4. Python 3 for `web/pty-host.py` (terminal tab)
5. Writable dirs: `/root/.cursor-phone/` (transcripts, secret, pids), `/root/.grok/` (sessions, agent-host)

## Optional
- Serena: `/root/.local/share/uv/tools/serena-agent/bin/python` + `serena-dashboard.py` for browser Serena button
- Skills/commands under `~/.cursor` and `~/.grok`
- Termux wake-lock / `termux-open-url` for phone launchers in `bin/`
- `grok agent serve` on `:2419` exists in `bin/start` but UI chat uses **stdio**, not that HTTP serve

## PC (Windows) now
- `npm install` done; UI can run for front-end work
- Chat/PTY/threads/Serena **will not work** until paths are parameterized or runtime is Linux matching `/root` layout
