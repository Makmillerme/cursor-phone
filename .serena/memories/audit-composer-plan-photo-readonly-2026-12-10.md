# Read-only audit: composer / plan / photo (2026-12-10)

Scope: composer.tsx, composer-chips-field.tsx, chat-screen.tsx, chat-model.tsx (plan), phone-shell.tsx. No edits.

## Broken / incomplete
1. `compactComposer` setting saved but never passed to `<Composer>` (ChatScreen). Compact path uses Textarea without /@ chips — landmine if wired later.
2. `--kb-overlap` published in phone-shell pinShell but unused in CSS/components (dead).
3. `PlanPrompt.onDone` / `clearPlan` wired from chat-screen but PlanPrompt never calls `onDone` — no dismiss UI; card only clears on thread switch (`openThread`).
4. Edit resend photos: `beginEdit` sets `data` only from data-URL (`src.includes(",")`); otherwise empty `data` + mime `image/png` — resend can drop image bytes.
5. `insert(@path)` appends to draft end only — ignores caret / chips mid-text.
6. `Composer.spellCheck?` prop declared unused; fields hardcode `spellCheck={false}` (intentional anti-IME, API dead).
7. Android gallery multi-select still limited (accept=image/* + multiple) — known open.

## Looks fixed
- Photo/file strips: `data-h-scroll`; chat carousels `touchAction: pan-x pan-y`; composer strip + shell allowlist.
- Inline chips: ComposerChipsField tokenize /cmd + @file; slash menu insert + caretHintRef.
- Plan chrono: mergePlanPrompt freezes afterMessageId; built OR; buildPlan marks built and runPrompt/queue at end; UI hides Build.
- Edit composer: footer dock (not mid-list), pinShell + data-edit-composer focus.
- Keyboard: pinShell vv; composer sheets keep KB; non-composer sheets blur.
- Focused height avoids height:auto (Android blur).

## Fragile
- contentEditable text paste (no plain-text sanitize).
- canSend/_command largely unused vs local sendEnabled.
- planAnchorMissing → last message fallback.
