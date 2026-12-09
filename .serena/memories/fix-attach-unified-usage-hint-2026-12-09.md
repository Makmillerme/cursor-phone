# Unified paperclip + remove Plan usageHint (2026-12-09)

## Done on disk (needs HOST promote)
1. **PlanAbout** (`web/components/settings-sheet.tsx`): removed caption `t("settings.usageHint")` under monthly %. Usage card keeps plan / % bar / period / reset / payg / open-plan.
2. **Composer attach** (`web/components/composer.tsx`): single Paperclip → hidden `<input type="file" multiple>` via `attachRef` (no `accept`). System picker on Android exposes Files + Gallery in one sheet. Dropped Gallery/Files DropdownMenu.
3. **i18n**: removed unused `settings.usageHint`, `composer.pickGallery`, `composer.pickFiles`. Kept `composer.addPhoto` for sr-only. Fixed misplaced `threads.deleteTitle`/`deleteCancel` under composer block → threads section.

## Why Gallery broke earlier
`accept="image/*"` + `multiple` on Android WebView often returned 1 file; stripping `accept` from a gallery-only input broke the gallery path. Unified no-accept multi input is the fix.

## Promote
Status: **DONE** — usageHint removed + Gallery/Files sheet on HOST.
