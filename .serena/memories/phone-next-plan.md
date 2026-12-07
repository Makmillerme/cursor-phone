# Phone UI (updated 2026-12-07, agent pass)

## Keyboard
Viewport is `resizes-content` in `web/app/layout.tsx`. The shell no longer uses `visualViewport.offsetTop`. Height shrinks only when the visual viewport is shorter than the window. Body stays fixed so the page does not pan. Chat resticks to the latest message on viewport resize. Mode and model open in a bottom Sheet, not a dropdown over the field.

## Chat chrome
The message column is `overflow-x-hidden` with `wrap-anywhere`, so long paths do not create a horizontal scroll. Tool steps are collapsed `details`, summary is the tool title plus status. Pending assistant text with no tokens yet shows the shadcn `Spinner` (`components/ui/spinner.tsx`, Loader2Icon + animate-spin) instead of an ellipsis. Thought stays a collapsed details block.

## History
Assistant replies are appended to `/root/.cursor-phone/transcripts/<id>.jsonl` from `web/app/api/chat/route.ts`. Opening a thread and the first-load autoload render that file. Older threads without a file still show user prompts plus `grok-last-turn-summary` when that file exists. No database: the journal is append-only and read with fs promises.

## Slash commands
`session/new` `_meta.availableCommands` is kept on the session and returned by `describe()`. Typing `/` in the composer lists those commands. A pick becomes a removable badge. Send prefixes the draft with `/name`. Commands the agent does not list are not invented.

## Browser
Third tab in `web/components/phone-shell.tsx`. Tabs accept only `127.0.0.1` and `localhost`. The Serena button posts `/api/browse`, which starts `web/scripts/serena-dashboard.py` for `/root/cursor-phone` with the dashboard on and no external browser. The iframe loads that local URL.

## Build
`npx tsc --noEmit` and `npx next build` (Next.js 16.5.0) succeeded in `web/`. The page server was not started. Show it with `start cursor` from bare Termux.
