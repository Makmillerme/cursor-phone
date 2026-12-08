Compact edit Composer cancel UI (read-only map, 2026-12-08).

web/components/composer.tsx:
- Prop: onCancel?: () => void (with compact?: boolean)
- Markup (toolbar, when onCancel set):
  Button type=button variant=ghost size={compact?sm:default} className=shrink-0 onClick={onCancel}
  child XIcon size-3.5 + sr-only t("files.cancel")

web/components/chat-screen.tsx:
- editingId state; beginEdit(message) sets editingId + draft/photos/mode/config
- cancelEdit(): setEditingId(null); setEditDraft(""); setEditPhotos([]); setEditCommand(null)
- Also called after submitEdit and on activeId change
- Inline compact Composer when editingId===message.id; passes onCancel={cancelEdit}
- Main bottom Composer hidden while editingId truthy
- Pencil Button onClick beginEdit(message)

Plan: remove cancel Button + onCancel; outside-click dismiss via cancelEdit; keep cancelEdit for submit/activeId.