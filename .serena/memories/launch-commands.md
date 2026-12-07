# Launch commands

Bare Termux and this Ubuntu are different shells. Commands installed as real files in Termux bin `/data/data/com.termux/files/usr/bin`: `start`, `start-cursor`, `start-serena`, `start-sequential`. They call `proot-distro login ubuntu`. Inside Ubuntu the same names resolve to `/root/cursor-phone/bin`.

- `start cursor` holds a Termux wake lock and runs `grok -c`. Login is `/root/.grok/auth.json`. This is the window until a phone page exists.
- `start cursor server` starts `grok agent --no-leader serve` on 127.0.0.1:2419. Secret is `/root/.cursor-phone/secret` mode 0600. Log is `serve.log`. Verified start and stop from inside Ubuntu on 2026-12-07.
- `start cursor stop` and `start cursor status` manage that process.
- `start serena` runs `serena start-mcp-server --context=grok --project-from-cwd` (stdio, same as ~/.grok/config.toml).
- `start sequential` runs `/usr/bin/node /usr/local/bin/mcp-server-sequential-thinking` (stdio). Boot message confirmed.
- If `/root/.cursor-phone/url` contains a URL, `start cursor` starts the server and calls `termux-open-url`. The file is absent, so the page is not wired.
- `proot-distro` cannot be executed from inside this proot, so the bare-Termux hop was not run end to end. Symlinks from Termux bin into `/root` were rewritten by proot; the installed commands are regular files.

Do not build the phone page until the user asks. No native APK: there is no display and no WebView toolkit here.