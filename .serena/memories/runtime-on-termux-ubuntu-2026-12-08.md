# Runtime on Termux Ubuntu (2026-12-08)

## Layout
- Git clone kept at `/sdcard/Download/cursormobile` (user request).
- Runnable tree: `/root/cursormobile` (symlinks + node-gyp need Linux FS; sdcard EACCES on symlink).
- `npm install` in `/root/cursormobile/web`: 632 packages; `node-pty` loads; `next` bin present (~804M tree).

## Cursor CLI / agent attach
- App host: `web/lib/acp-host.ts` spawns `agent acp` (ACP JSON-RPC), clientInfo `cursor-mobile`.
- On this machine `/root/.local/bin/agent` → Grok Build 2.0.15 unified (`agent-host`), logged in as `gerukmaks444@gmail.com`.
- Verified: `initialize` (protocol 1), `authenticate` (`cursor_login`), `session/new` (cwd `/root`, modes available).
- Conclusion: Mobile can attach to this CLI session agent; chat path is ACP stdio, not `grok agent serve`.

## Caveats
- `bin/start` still hardcodes `/root/cursor-phone` and `~/.cursor-phone`; app code prefers `~/.cursor-mobile` + env overrides.
- Workspace must be selected in UI before chat (`requireWorkspace`).
- Do not `npm install` on Download path.
