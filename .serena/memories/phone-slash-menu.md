# Slash menu on the phone

Typing `/` in the chat composer opens a scrollable menu. The list is `GET /api/commands` from `web/lib/slash-catalog.ts`: Grok builtins parsed from `/root/.grok/docs/user-guide/04-slash-commands.md` (including aliases such as `/clear`), then Cursor and Grok skills (`user-invocable: false` skipped), then `.cursor/commands`. Builtins win a shared name. The menu does not spawn `grok` on `/`.

A recognized name becomes a badge. Send keeps `/${name} args` once. A skill with a file path is sent as `skill` and `app/api/chat/route.ts` rewrites the agent prompt via `skillPrompt` so the model reads that SKILL.md. Builtins such as `/compact` stay plain text. `initialize` `_meta.availableCommands` is captured in `grok-session.ts` and merged by command name onto the catalog.

Live page after this change: pid in `/root/.cursor-phone/web.pid`, `http://127.0.0.1:3000`. Refresh the phone. `/api/commands` returned 122 commands.
