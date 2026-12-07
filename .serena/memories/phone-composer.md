# Chat composer

Enter on the on-screen keyboard inserts a newline. The form sends only when the send button is the submitter (`data-send`). The textarea uses `enterKeyHint="enter"`. Height stays capped at 128px; the send button stays h-12.

Photos: the image button opens `accept="image/*"`. The client compresses to JPEG, max edge 1600, at most 4 photos and about 1.4MB each. They go to `POST /api/chat` as `{ mimeType, data }` and into ACP `session/prompt` as `{ type: "image", mimeType, data }`. A photo can be sent without text. The user bubble shows the thumbnails.

Modes: `session/new` on this Grok build returns Agent (`default`), Plan (`plan`), and Ask (`ask`). `session/set_mode` accepts those ids. `debug` is rejected as an unknown mode id. The composer shows every mode the session reports, labeled Агент, План, Запитання. The chosen id is applied with `session/set_mode` immediately before the prompt. There is no Debug mode to expose.

Phone UI edits stay invisible until `NPM_CONFIG_CACHE=/root/.npm-cache npx next build` in `web/` and a restart of `next start`. The production build that includes these three changes is already written. The page was not running when that build finished; open it from bare Termux with `start cursor`.
