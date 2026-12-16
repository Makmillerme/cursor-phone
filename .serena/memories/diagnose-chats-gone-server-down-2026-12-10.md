# Chats «зникли» — дані на місці, HOST був down (2026-12-10)

## Symptom
User: знову попропадали чати/повідомлення після переходу на нову структуру (Prisma + `/root/cursormobile`).

## Reality
- Data OK: `app.db` 6 threads / 352 msgs; main `0ef63412` 166 msgs (85u/81a); jsonl 172 lines under `%2Froot%2Fcursormobile`.
- Active workspace `/root/cursormobile`; Workspace row aliases include Project path.
- Soft-deleted only ping + empty thread; main threads `deletedAt=null`.
- **HOST `:3000` was stopped**; `/root/Project/cursormobile` bind missing (empty dir).

## Recovery
1. `mount --bind /root/cursormobile /root/Project/cursormobile`
2. `start cursor` → HTTP 200
3. `GET /api/threads` → 2 threads (0ef63412 85 prompts, 7ae9467e 78); `?id=` returns tail msgs.

## Not a Prisma wipe
New structure still holds history. Empty UI was dead next-server + missing bind after restart/kill.
