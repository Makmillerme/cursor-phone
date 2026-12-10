# Rule: signal tool / runtime errors in chat + Serena

Коли в ході відповіді є failed tool / runtime error (ToolsBlock «помилка», Shell fail, MCP, tsc, тощо):

1. **Serena** — `error-<short>-YYYY-MM-DD`: tool, symptom, cause, correct usage, follow-ups.
2. **Чат — у самому кінці відповіді** окремим абзацом у форматі:
   `Помилки: <короткий опис>`
   (EN: `Errors: …`). Префікс «Помилки:» / «Errors:» у GUI червоний (`text-destructive` у `ChatRichText`); опис після двокрапки — звичайний текст.
3. Не ховати fail за successful workaround — все одно рядок у підсумку.
4. Якщо помилок не було — блок «Помилки:» не писати.

UI: `web/lib/chat-rich-text.tsx` → `errorsSummaryNodes`. Product ToolsBlock fail-detail — окремий backlog, не плутати з цим підсумком.
