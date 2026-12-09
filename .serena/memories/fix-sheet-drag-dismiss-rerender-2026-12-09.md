# Fix: bottom sheet snap/re-render on drag dismiss (2026-12-09)

## Cause
`SheetContent` тримав `dragY` у React state → ререндер дітей на кожен pointermove.
`endDrag(true)` робив `setDragY(0)` перед close → sheet **підстрибував назад**, потім animate-out.

## Fix (`web/components/ui/sheet.tsx`)
- Translate через ref/`style` імперативно (без setState під час drag)
- На dismiss: **не** скидати offset, одразу close
- На cancel: animate transform назад до 0
- SheetPortal: початковий container з `[data-shell]` без зайвого remount
