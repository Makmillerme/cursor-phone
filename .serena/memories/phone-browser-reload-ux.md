# Browser reload UX (2026-12-08)

- Toolbar: Back → Reload (`RotateCwIcon`, `browser.reload`); disabled on home.
- Removed pull-to-refresh (`pullRef`/`rememberPull`/`releasePull` + iframe touch handlers).
- `useEmbed`: no pending Spinner — show proxy immediately; upgrade to direct when `/api/embed` says embeddable (cache kept).
- i18n: `browser.reload`; `browser.feedFail` no longer mentions pull-down.
