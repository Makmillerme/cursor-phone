# FAB tools toggle close (2026-12-09)

Second tap on wrench did not hide the menu: pointerdown forced `setOpen(false)` then short-tap pointerup always `setOpen(true)`.

Fix in `editor-fab.tsx`: capture `openOnDown`; do not close on pointerdown; short tap → `setOpen(!openOnDown)`.

HOST needs `/promote`.
