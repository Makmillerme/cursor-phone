# Promote OK 2026-12-09 ~10:54 UTC

User confirmed promote. Verified:
- HOST :3000 pid 16904, HTTP 200
- DEV stopped
- `web/.next/BUILD_ID` 10:54:07 >= sources (composer/phone-shell/globals/chat-rich-text/settings-sheet; max src chat-rich-text 07:15:48)

Shipped in this promote pack:
- Plan usageHint removed
- Paperclip → sheet: large Gallery (`accept=image/*`) + Files
- pinShell visualViewport offset (black bar) + composer overscroll/touch lock
- ChatRichText HTML tables (no raw pipe pre)

Memories: `fix-gallery-blackbar-composer-scroll-2026-12-09`, `diagnose-stale-topic-bleed-raw-table-2026-12-09`, `fix-attach-unified-usage-hint-2026-12-09`.
