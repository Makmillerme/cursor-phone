# Fix: ghost plan card, Serena browser, full URLs, composer gap (2026-12-09)

## Ghost plan card
- Cause: any completed tool with `*.plan.md` in paths called `mergePlanPrompt` + silent open-file.
- Fix: gate to CreatePlan tools only (`create plan` / `create_plan` in title/kind). No auto `cursor-mobile-open-file` on hydrate.
- File: `web/components/chat-model.tsx`

## Serena browser hijack
- Cause: `dashboard-watch` probed :24282 and `publishBrowser(reveal:true)`.
- Fix: drop 24282 from PORTS; force `--enable-web-dashboard false` in `withSerenaPhoneArgs` (alongside open-web-dashboard False).
- Files: `web/lib/dashboard-watch.ts`, `web/lib/cursor-mcp-config.ts`
- Serena MCP works without dashboard UI.

## Links / blue code
- Full URL labels (no shorten/truncate); paths still shorten.
- Code tone = foreground mono (not sky); slash stays sky; `@` chip only if path-like (`/` or extension).
- File: `web/lib/chat-rich-text.tsx`

## Composer gap
- Non-compact card: `flex flex-col gap-2`; toolbar `pt-1.5`.
- File: `web/components/composer.tsx`

HOST needs `/promote`. Do not auto-promote.
