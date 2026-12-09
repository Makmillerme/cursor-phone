# Diagnose: old-topic text + raw table in new reply (2026-12-09)

## What user saw
After gallery/blackbar question, chat showed unformatted `### Файли / символи` + pipe table about `ContextTokenBadge` (previous topic). Button «Вниз» visible.

## Cause (phone jsonl turn 81)
Same assistant bubble streamed **two topics**:
1. Parts 0–6: finish leftover ContextTokenBadge investigation («Запишу висновок…»).
2. Parts 8+: real answer for gallery / black bar / composer scroll.

Not a DOM ghost. Long thread (~82 msgs; one assistant had 585 parts) + agent continuity after compaction/resume → model continues unfinished prior work, then answers the new ask. Server/client faithfully recorded ACP `agent_message_chunk`s.

## Why «без форматування»
`ChatRichText` previously rendered GFM tables as monospace `<pre>` (`fix-chat-parts-desync`).

## Fix on disk
- `web/lib/chat-rich-text.tsx`: real HTML `<table>` via `MarkdownTable` / `isTableSeparator`.
- Gallery/blackbar/scroll + HTML tables: **DONE** on HOST. Topic-bleed mitigation still open (new thread on huge context).

## Mitigation for bleed
New thread when context is huge; not a hydrate merge bug. Msg 77 similarly mixed multi-photo + context tokens.
