# ERROR REPORT: get_command_or_subagent_output (2026-12-09 ~01:43)

## Signal
У чаті ToolsBlock: `get_command_or_subagent_output` → статус **помилка** (червоний `!`).
Скрін: `/root/.grok/agent-host/projects/root-Project-cursormobile/assets/image-1796859849605-0.jpg`

## Cause
Агент викликав Cursor `AwaitShell` з `task_id` = UUID user Terminal (`7a5bd92d-…`) замість shell job id.
Host відповів: «You should NOT wait for subagents to complete…» → tool failed → ACP/step `status=failed`.
Це **не** баг Mobile GUI render; це failed agent tool у стрімі.

## Correct usage
- User PTY: `cursor-mobile` `send_terminal` / `read_terminal` (не AwaitShell).
- AwaitShell лише для background shell jobs цього агента з валідним shell_id; не для Mobile terminal tab ids і не для Task subagents.
- Після `send_terminal` — `read_terminal` або Serena `execute_shell_command` для tsc.

## Product follow-ups (backlog, не роби без OK)
1. У ToolsBlock при `status=failed` показувати короткий error text з `step.diff`/detail, не лише «помилка».
2. Авто-розгортати ToolsBlock якщо є failed steps.
3. Опційно NoticeBlock «N інструментів з помилкою» у хронології.
4. Agent workflow: будь-який failed tool → Serena `error-*` memory + явний рядок у відповіді чату.

## Related
- `mem:fix-shell-command-chronology-render-2026-12-09` (окремо: порядок Shell vs tools)
- `mem:rule-agent-signal-tool-errors` (процес сигналізації)
