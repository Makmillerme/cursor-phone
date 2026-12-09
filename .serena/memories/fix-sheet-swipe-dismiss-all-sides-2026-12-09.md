# Sheet swipe dismiss (усі сторони) + без snap-back (2026-12-09)

## Симптоми
- Нижні sheets закривались лише з ручки зверху
- Side sheets без swipe
- Анімація: тягнеш вниз → наполовину → знову «розкривається» → потім ховається (CSS `slide-out` бився з inline `translate`)

## Fix `web/components/ui/sheet.tsx`
- Swipe dismiss для bottom/top/left/right з усього контенту (не лише handle)
- Threshold ~72px; вертикаль лише коли scroll на краю (вкладені ScrollArea теж)
- Handle завжди дозволяє dismiss навіть при scrollTop>0
- На dismiss: `data-drag-dismiss=1` → animate off-screen → потім close; CSS `animate-none` на closed щоб не було snap-back
- Прибрано generic `transition` з SheetContent (воював з drag)

На диску; HOST після `promote-cursor`.
