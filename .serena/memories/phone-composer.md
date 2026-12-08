# Chat composer

Enter on the on-screen keyboard inserts a newline. The form sends only when the send button is the submitter (`data-send`). The textarea uses `enterKeyHint="enter"`. Height stays capped at 128px; the send button stays h-12.

Attachments (2026-12-08): Paperclip «Додати файл», `<input type=file multiple>` with no `accept`. Raster images still JPEG-compress (max edge 1600, ~1.4MB). Other files up to 4MB are written to `{workspace}/.cursor-phone-uploads/` and sent as ACP `resource_link`. Limit 4. See `mem:phone-composer-attach`.

Modes: `session/new` returns Agent, Plan, Ask. `debug` is rejected. Composer shows session modes. Chosen id is applied with `session/set_mode` immediately before the prompt.

Model picker: families only; unified «Роздуми» sheet; Fast switch. Auto lists only models enabled in settings (`hiddenModels`). See `mem:phone-composer-models`.
