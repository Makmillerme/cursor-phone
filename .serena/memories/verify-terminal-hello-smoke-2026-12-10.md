# Terminal hello smoke (2026-12-10)

PASS via cursor-mobile MCP.

- list_terminals: only agent shell initially (216f93d4...); send_terminal without id opened user bash 074442be-987e-4c2c-a54b-0796b0d81db8
- send_terminal data=`echo привіт світ` submit=true
- read_terminal output contained clean Cyrillic line: `привіт світ` (no mojibake)
- Plan: .cursor/plans/terminal-hello-smoke_d9e7868c.plan.md
- No app code changes (plan forbids)
