# Fix: ShellCommandBlock chronology in chat render (2026-12-09)

## Symptom
«Виконання команди» з’являлось не по хронології відносно інших tool steps у тому ж tools part (усі shell зверху, потім ToolsBlock).

## Cause
`renderParts` у `web/components/assistant-message.tsx` робив `filter(isShellishStep)` → усі ShellCommandBlock, потім `otherSteps` → ToolsBlock.

## Fix
Ітерація `part.steps` у порядку прибуття: consecutive non-shell → ToolsBlock runs; shell → ShellCommandBlock на місці.

## Plan audit (tabs-and-keyboard)
Усі todos уже в коді: editor `activeRef`/`openTab`; composer keepKeyboard/blur/preventDefault/onCloseAutoFocus; browser home wordmark+hint+chips; `isShellishStep`+`normalizeToolKind`; i18n `chat.commandRun`/`commandRunning`. HOST лише після `/promote`.
