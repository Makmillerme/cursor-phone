# Fix: composer input card chrome (detached bubble)

Date: 2026-12-09

## Bug
After the composer-strip change (`mem:fix-plan-chrono-image-zoom-composer-strip-2026-12-09`), non-compact composer showed a detached text bubble above Agent/Auto/attach/send. Screenshots: textarea looked like its own rounded gray bubble; toolbar sat below outside that border; a faint outer rounded outline cut through the controls.

## Root cause
- Form (non-compact): `bg-transparent` — photos/commands stay above the card (intended).
- Wrapper around textarea+toolbar: `rounded-2xl bg-background` **without** border/padding.
- Shadcn `Textarea` still applied `border border-input` + `dark:bg-input/30` (+ composer `rounded-xl`) → nested bubble for text only.

## Fix (`web/components/composer.tsx`)
- Wrapper: `rounded-2xl border border-border/70 bg-background p-1.5`.
- Non-compact textarea: `border-0 bg-transparent shadow-none focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent` (keep `rounded-xl` sizing).
- Toolbar row: `px-0.5 pb-0.5` when not compact.
- Photos strip remains **above** the card (outside wrapper) — horizontal scroll row unchanged.
- Compact (edit) form chrome unchanged (`rounded-2xl border` on form).

## Verify
- DEV `:3001` or HOST after explicit `/promote`.
- Type multi-line draft: one bordered card containing text + mode/model/attach/send.
- Attach photo: preview row sits above the card, not inside the text field.

## Related
`mem:fix-plan-chrono-image-zoom-composer-strip-2026-12-09`, `mem:phone-composer`
