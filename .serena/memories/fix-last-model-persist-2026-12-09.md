# Fix: автозавантаження останньої моделі (2026-12-09)

Раніше **не** було. Тепер:
- `localStorage` ключ `cursor-mobile:last-model:<workspace>` — `{ model, reasoning_effort?, fast? }`
- `setConfig` для model/effort/fast → `writeLastModelPrefs`
- Catalog load → `readLastModelPrefs` → `applyCatalog(..., prefs)` якщо в треді немає model

Файли: `web/components/chat-model.tsx`
