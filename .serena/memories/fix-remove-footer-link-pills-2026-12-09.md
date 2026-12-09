# Прибрано footer link pills знизу assistant (2026-12-09)

## Що
Користувач: прибрати посилання що додаються знизу повідомлень (часто `http://127.0.0.1:…` з tool urls / Serena).

## Зміна
`web/components/assistant-message.tsx`:
- видалено `serverLinks` + `messageText`
- прибрано рендер `ChatLinkPill` footer під diffs
- прибрано імпорти `ChatLinkPill`, `localServerUrls`, unused `AssistantPart`

Inline pills у тексті (`ChatRichText`) лишаються — лише окремий блок знизу.

Статус: на диску; HOST після `/promote`.
