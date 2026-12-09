# Account usage snapshot (Grok / agent CLI)

Дата: 2026-12-09
Джерело: `agent usage --json`

## Plan
- Plan: **Pro+**
- Monthly limit used: **~38.1%**
- Next reset: **2027-01-07 11:33 UTC**
- Pay-as-you-go: disabled

## Basic vs premium
CLI **не віддає окремий breakdown** «базові / преміальні» запити для цього акаунта — лише один monthly `usedPercent`.
`grok usage` інколи показує `some of the plan's usage couldn't load: Internal error`, але JSON від `agent usage --json` стабільний з одним bucket.

Якщо потрібен класичний Cursor Desktop split Fast/Premium — його тут у Grok Build usage API не видно.

## Перевірка
```bash
agent usage
agent usage --json
```
