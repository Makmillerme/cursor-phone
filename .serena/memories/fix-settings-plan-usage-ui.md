# Фікс: UI плану й використання в Settings

Статус: **на диску, чекає /promote** (2026-12-09 ~00:50)

## Чому «не працює» після попереднього promote
`agent usage --json` часто віддає валідні `plan`+`usedPercent`, АЛЕ:
- `partialFailure: "Internal error"` (і stderr `grok: some of the plan's usage couldn't load`)
- `payAsYouGo.mode: "unknown"`
UI показував це як помилку → виглядало зламаним.

## Fix
- `web/app/api/agent-tools/route.ts`: парсить **stdout** JSON; гасить Internal error якщо % є; `unknown`→`disabled`
- `PlanAbout`: паралельно `usage`+`about` (subscriptionTier fallback); дружні payg labels; не світить Internal error
- i18n: `usagePaygOn` / `usagePaygOff`

Після `/promote` Settings → План має показати Pro+ і ~39% без червоної/бурштинової «Internal error».
