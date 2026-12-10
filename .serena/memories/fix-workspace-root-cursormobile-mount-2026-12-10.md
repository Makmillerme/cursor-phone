# Fix: cursormobile as peer root with Project/Download (2026-12-10)

## Change
Virtual `/` mounts: Project, **cursormobile** (`/root/cursormobile`), Download.
- `workspace-roots.ts`: mount id `cursormobile`; `canonicalLocalWorkspacePath` prefers `/root/cursormobile` over Project bind; hide nested `Project/cursormobile` in browse; ranked `findMountForPath`.
- `workspace-target.ts`: canonicalize on set/get + migrate `workspaces/%2Froot%2FProject%2Fcursormobile` → `%2Froot%2Fcursormobile`.
- Gate UI icon `AppWindowIcon` + i18n hints.

HOST needs `/promote`.
