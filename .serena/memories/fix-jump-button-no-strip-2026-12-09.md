# Jump «Вниз» без чорної смужки (2026-12-09)

Смужка була не фоном кнопки, а **зарезервованим рядом** у flex над Composer (порожня зона = чорний фон shell).

Fix `chat-screen.tsx`: кнопка `absolute inset-x-0 bottom-full` над Composer — літає поверх чату; фон лише в pill (`bg-background/80`), поза кнопкою прозоро.

На диску → `promote-cursor`.
