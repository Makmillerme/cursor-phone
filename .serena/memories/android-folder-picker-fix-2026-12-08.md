# Android folder picker fix (2026-12-08)

## Cause
`ProjectLauncher` «Відкрити проєкт» завжди бив у `/api/workspace/pick` → `pickFolderNative` (Win Forms / osascript / zenity). На Android/Termux немає GUI-діалогу → помилка «Немає системного діалогу…».

## Fix
- Launcher → phase `pick` → in-app `WorkspaceGate` (browse API), не native dialog.
- Linux browse roots: Home, /root, /sdcard, Download, storage, /.
- `/api/workspace/storage` + `termux-setup-storage` request; skip path for /root-only.
- Leave workspace → pick gate again.
- Rebuild + restart via `start cursor`.
