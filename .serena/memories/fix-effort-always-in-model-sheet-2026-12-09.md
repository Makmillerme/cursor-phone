# Always show Роздуми in model sheet (2026-12-09)

Cause: effort block gated by `effortAllowed` (hidden for Auto/default). User on Auto saw empty top of model menu.

Fix `composer.tsx`: always render effort options at top of model Sheet when `reasoning_effort` config exists; removed `effortAllowed` gate.
Status: **DONE** — promoted + verified (Роздуми visible).
