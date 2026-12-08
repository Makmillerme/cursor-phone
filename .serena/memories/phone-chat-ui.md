# Chat UI closer to Cursor Desktop (2026-12-08)

Problem: Phone chat showed raw `serena: tool` / `готово` rows and JetBrains Mono for everything — hard to read vs Cursor (Thought, Explored N tools, prose).

Changes:
- `Source_Sans_3` for UI prose; JetBrains only for mono/code (`layout.tsx` + `globals.css`).
- `assistant-message.tsx`: Thought / Thinking collapsible; tools aggregated as Exploring/Explored · N with expandable rows; no per-line status wall.
- `chat-rich-text.tsx`: light markdown (**bold**, `code`, fences, lists, links).
- User bubbles: secondary soft pill, sans 15px.
- Thought buffer 12k (was 800).
- shadcn `collapsible` added.
- i18n: `chat.thinking`, `chat.explored`, `chat.exploring`.
