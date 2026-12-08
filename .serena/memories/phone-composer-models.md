# Composer models vs thinking levels

**Роздуми** only when selected family has thinking variants AND not `auto`/`default`.

Main composer: `setConfig` → `pickerFromCatalog` rebuilds configs.
Edit composer: local `editConfigs`/`editModels`/`editConfig`; `onEditConfig` → `pickConfig()` (same picker + withVisibleModels) so effort button appears/disappears like the main input when switching models.

Composer also gates `effortAllowed` for auto/default as a safety net.
`send()` / `editAndResend` use `resolveVariantId` for ACP model id.