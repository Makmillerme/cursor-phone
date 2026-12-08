Investigation 2026-03-08: terminal-screen.tsx duplicates term.agentHint for agent-shell.

Cause:
1) Banner (lines 367-375): when ordered has tabs but no user tab AND active tab is agent, shows border-b bar with t("term.agentHint") + Button t("term.openUser") ("Відкрити термінал").
2) Per-tab agent header (lines 385-389): for every agent tab, shows another line — agent shell uses t("term.agentHint") again; other agent tabs show tab.command.
i18n (web/lib/i18n.ts): term.agentHint = "Лише перегляд — дзеркало CLI..."; term.openUser = "Відкрити термінал".

Result for agent-shell with no user terminals: same hint twice + redundant open button (toolbar already has Plus via add() at 352-355).

Recommendation: remove banner block 367-375; keep single subtle per-tab hint at 385-389; open via toolbar + only.