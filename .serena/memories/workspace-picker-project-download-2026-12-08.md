# Workspace picker: Project + Download only (2026-12-08)

## Policy
- Allowed roots: `/root/Project` (created) and `/sdcard/Download`
- Virtual `/` lists only those two mounts; Android system paths denied in browse + workspace POST + clone parent
- Hidden/dot dirs filtered from listing

## UI
- `WorkspaceGate`: no path input; card FM; mobile breadcrumbs `/ › Project|Download › …`
- Folder-up chevron; header Back → launcher
- Soft opacity while navigating (no full remount flash)

## Files
- `web/lib/workspace-roots.ts`, `fs-browse.ts`, `components/workspace-gate.tsx`
