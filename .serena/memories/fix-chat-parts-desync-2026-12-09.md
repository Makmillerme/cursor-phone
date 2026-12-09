# Fix: chat parts desync / Dumka spam (2026-12-09)

## Symptom
Alternating Dumka + Doslidzheno 1, raw markdown tables, mid-word cuts.

## Cause
appendThought only merged when last part was thought; each research tool between chunks opened a new ThoughtBlock + ToolsBlock(count=1).

## Fix
1. assistant-parts appendThought — grow latest thought across intervening tools/notice.
2. assistant-message coalesceParts — before first text, merge thoughts and tools for display.
3. chat-rich-text — GFM tables as monospace pre.

Status: **DONE** — promoted.
