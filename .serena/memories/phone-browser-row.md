# Browser row and local server links

The browser toolbar is one row on `bg-background`: address input, tabs button (bottom sheet), plus. The tab strip is no longer a second row, and the input no longer uses the lighter input fill.

Agent shell output is not copied into the phone PTY. `web/lib/local-url.ts` finds `localhost`, `127.0.0.1`, `0.0.0.0`, and `::1` URLs in execute-tool results and assistant text, rewritten to `127.0.0.1`. The page loads in the in-app browser. A link under the reply switches to the Браузер tab. History links do not open until tapped.

Live page after this change: pid in `/root/.cursor-phone/web.pid`. Refresh the phone.
