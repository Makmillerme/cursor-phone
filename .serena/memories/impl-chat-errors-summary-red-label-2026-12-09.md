# Impl: red «Помилки:» summary label in chat (2026-12-09)

## UX
Кінець відповіді агента: абзац `Помилки: …` / `Errors: …`.
У `ChatRichText` (`errorsSummaryNodes`) лише префікс «Помилки:»/«Errors:» — `text-destructive`; текст після `:` звичайний.

## Files
- `web/lib/chat-rich-text.tsx`
- Rule: `mem:rule-agent-signal-tool-errors`

HOST: `/promote` when user asks.
