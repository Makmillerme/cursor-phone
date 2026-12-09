# Investigate: multi-photo chat bubble shows one (2026-12-09)

Read-only trace of composer attach → send → user bubble.

## Verdict
- **Render path is NOT first-only.** `chat-screen.tsx` maps all `message.images` with `flex-wrap` (no CSS hide).
- **Optimistic send maps all** photos with non-empty `src` into `UserMessage.images`; POST sends full `images[]`.
- **Persistence gap (committed HEAD):** `POST /api/chat` appendMessages wrote user row **without** `images`/`files`; `messageFrom` forced `images: []`. Working tree fixes both; on-disk phone jsonl still has **0** user rows with `images` key (HOST not promoted / no photo turns since fix).
- **Likely in-session multi→one:** Gallery input `accept="image/*"` + `multiple` on Android WebView often returns **FileList length 1**. Not a bubble `.map([0])` bug.
- **Latent hydrate footgun:** `mergeReplay` keeps remote if `message.images.length > 0` even when local has *more* images.

## Send path
1. `composer.tsx` L577–595 — gallery (`accept=image/*` multiple) / files (multiple) → `onAttach(files)`
2. `chat-model.tsx` `addPhotos` L710+ — `prepareAttachment`, append up to 5
3. `send` L1462 → `runPrompt` L1041
4. Optimistic L1063 — `images: photos.filter(src).map(src)`
5. Fetch L1128 — `images: photos.map({mimeType,data,name})`
6. `route.ts` `readAttachments` L30; prompt all; WT `appendMessages` L197 `images.map(data-URL)`

## Render path
- `chat-screen.tsx` L409–425 — `message.images.map` → 96×96 thumbs + preview dialog

## Concrete fix — status
2–3 (+ persist/hydrate). **DONE** on HOST (`mem:fix-sheet-plan-photos-term-2026-12-09`).
1. **OPEN**: Android WebView + `accept=image/*` often returns FileList length 1 — Gallery kept for chooser UX (`mem:fix-gallery-blackbar-composer-scroll-2026-12-09`). Multi-pick workaround still needed.
4. **OPEN** optional MIME/magic-bytes harden.
See `mem:remaining-open-2026-12-09`.
