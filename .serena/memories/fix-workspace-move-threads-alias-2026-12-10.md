# Fix: перенос cursormobile на рівень з Project зламав треди/правки (2026-12-10)

## Cause
- Active workspace став `/root/cursormobile`, а phone store + host `workspacePaths` лишились на `/root/Project/cursormobile`.
- `migrateWorkspaceStateDir` **скипав**, якщо destination уже існував → 4 старі треди не змерджились.
- Host filter робив exact match → CLI сесії з Project path не видно.
- Порожній `/root/Project/cursormobile` без bind; Mobile був stopped.

## Fix
- `workspacePathAliases()` + host filter у `threads.ts` приймає обидва шляхи.
- `migrateWorkspaceStateDir` тепер **merge** threads/transcripts/deleted коли to існує.
- Ручний merge stores → 5 тредів під `%2Froot%2Fcursormobile`.
- Pins/active → `/root/cursormobile`. Rebuild + start :3000.
- Browse roots: Project, cursormobile, Download.

Verified: HTTP 200, threads count 5, auth logged in.
