# Cursor Phone — uk i18n, auto PTY, sheet speed (2026-12-08)

## Ukrainian locale
Remaining English UI on `uk` is translated in `web/lib/i18n.ts` (launcher, settings plan/customize/models, GitHub token, setup labels, files.ok, mode.multitask, etc.). Setup wizard hardcoded CURSOR CLI / LINUX CONTAINER / CURSOR ACCOUNT / setup kicker use i18n keys. SSH placeholders localized. Product names (Cursor, GitHub, CLI, SSH, Pro+) stay.

## Terminals created themselves
`TerminalScreen` is always mounted in the workspace shell (`hidden` CSS, not unmounted). A mount `useEffect` called `add()` once, which POSTed `/api/pty` `{action:"open"}` and spawned a user PTY even on the chat tab. Agent ACP PTYs still appear via `/api/pty?watch=1`; `phone-shell` still switches to Terminal when a new agent PTY arrives. Auto `add()` removed; empty state `term.empty`; user creates tabs with +.

## Left/right sheets were slow
Left `ThreadSheet`: `listThreads()` called `attachMessages` for up to 80 threads, each opening Cursor `store.db` sqlite via `readHostMessages`. Settings in the sheet footer remounted on every open and GET `/api/settings` spawned `agent --version` (20s) + `agent status` (30s), blocking the Node server.
Fix: list is summaries only; messages load on choose via `GET /api/threads?id=`. Settings GET is file+cache only unless `?cli=1` (when the settings panel itself opens); last CLI auth/version cached in `settings.json`. Prefetch threads/files on mount, cache last directory, Spinner while empty.

## Edit path
Serena `replace_content` fails without LS; overwrite via `create_text_file` or Python. Do not `npm run dev` unless asked.
