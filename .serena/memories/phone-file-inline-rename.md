# File sheet rename

Rename/create name editing is inline on the row: pencil replaces the folder/file name with shadcn `Input` + check/cancel. Create folder/file inserts a new row at the top of the list, not a detached form under Папка/Файл.
`mutateWorkspace` rename no longer `realpath`s the destination (ENOENT). Destination is checked with `path.relative` against the workspace root, then `rename`.
Verified 2026-12-08: pencil on `маклерсофт` edits that row; rename to `маклерсофт2` succeeded.
