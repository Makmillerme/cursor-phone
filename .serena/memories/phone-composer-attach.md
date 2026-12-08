# Composer attachments (any file)

- Attach button is Paperclip, label `composer.addPhoto` = «Додати файл». Hidden `<input type=file multiple>` has **no** `accept` (OS picker is not image-only).
- `prepareAttachment` in `web/components/photos.ts`: raster jpeg/png/webp/gif compress JPEG max 1600 / 1.4MB; other files max 4MB, base64. `preparePhoto` aliases it.
- Non-image chips: shadcn `Badge` + `FileIcon` + filename. Images keep thumbnail.
- POST `/api/chat` still uses `images` array but items may include `name`; jpeg/png/webp/gif → ACP `image` blocks; else `PromptFile` → write `{workspace}/.cursor-phone-uploads/` then ACP `resource_link` + text with paths (`web/lib/prompt-files.ts`, `agent-session.prompt`).
- Limit 4 attachments. User bubble shows `message.files` as badges.
- Verified 2026-12-08: input `accept=null`, attached `note.txt` + `demo.zip` chips appeared.
