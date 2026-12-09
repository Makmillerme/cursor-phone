# Пакет GUI #3 — вигляд чату / хронологія / composer (2026-12-09)

Статус: **на диску**, HOST підхопить після `/promote`.

## Симптоми (зі скріну)
- Великі завжди-відкриті блоки `Execute 'curl...'` з JSON знизу повідомлення
- Кнопка «Вниз» наїжджала на інпут
- Тег команди / фото — погана ширина / колонка
- Footer pills з URL (Serena/MCP) знизу повідомлення

## Cause shell cards
`readTool` вважав будь-який рядок `---` дифом → shell stdout з `---` ставав `step.diff` → `diffSteps` рендерив always-open pre **після** parts (поза хронологією).

## Fix
1. `web/lib/agent-session.ts` — diff лише `diff --git` або `@@`+`+++`
2. `web/components/assistant-message.tsx` — `diffSteps` ігнорує shell/Execute; реальні diff у **згорнутому** `DiffBlock`; **прибрано** `serverLinks` / footer `ChatLinkPill`
3. `chat-screen.tsx` — «Вниз» у колонці **над** Composer (не `absolute bottom-24`)
4. `composer.tsx` — command tag `w-fit`; photos `flex-nowrap overflow-x-auto`
5. `chat-rich-text.tsx` — кращий `**bold**` + `#` headings

Shell/tools лишаються в chronological `parts` як згорнуті «Досліджено».
Inline URL у тексті лишаються; окремий блок посилань знизу — ні.
Див. також `mem:fix-remove-footer-link-pills-2026-12-09`.
