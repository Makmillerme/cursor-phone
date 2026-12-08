# Hydration fix (theme)

## Symptom
React hydration mismatch on `<html>`: class order of `dark` and extra `style={{color-scheme:"dark"}}` from `next-themes`.

## Fix (2026-12-07)
- `web/app/layout.tsx`: `suppressHydrationWarning` on `<html>` (required by next-themes docs).
- `web/components/theme-provider.tsx`: `enableColorScheme={false}` (stops color-scheme style injection), keep `forcedTheme="dark"` for mobile-only dark UI.
- `web/components/ui/sonner.tsx`: hardcode `theme="dark"`, drop `useTheme()` to avoid server `undefined` → client theme mismatch.

App is mobile-only dark; no system theme switching.
