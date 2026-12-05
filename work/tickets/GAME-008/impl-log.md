
## Attempt 1

### Files touched
- `src/ui/portal/pixel-look-preview.ts`: `PreviewOp.slot`; private `boxOf`; new `headOpsOf(manifest, characterLook)` and `headOps(manifest, pixelLook)` (head/face/hair/headwear ops, front seated pose, no blink). Required because: single pure place for the head crop.
- `src/ui/checkin/PixelHead.tsx`: uses `headOps`; scale 2 if box fits 32 px else 1; `items-center`. Required because: draw the head group explicitly instead of cropping the body.
- `src/ui/portal/pixel-look-preview.test.ts`: fixtures moved to current keys (`avatar.body.sit.s`, `avatar.head.s`, `avatar.hair.<n>.s`); tests for previewOps (head+hair layers, null) and headOps (slot filter and tints, box/offsets, face+headwear, no blink/static, null).
- Not touched: ChatAvatar, WhosHere, CheckinWelcome, LookPreview (as planned).

### Checks
- `pnpm typecheck`: exit 0. `pnpm check:layers`: 1335 files, no violations. `pnpm format:check`: all files correct. `pnpm test`: exit 0. `pnpm build`: exit 0.
- DB checks (`test:db`, `schema:check`, `migrate:smoke`) skipped: no DATABASE_URL.

### Browser render
Real Chromium (Playwright): a throwaway vitest dump computed `headOps` from the real `public/sprites/office.json` (styles 0-3), then a scratch page drew those ops from `office.png` into 32 px round boxes with the same scale/centering as PixelHead (temp files deleted, outside repo). Seen: styles 1-3 show a head with hair, 2x, centred and uncropped in the circle; style 0 yields null (no such hair art) so an empty circle. Not tinted (the `tintedFrame` palette remap was not replicated, so colours were the raw grey art) and the real component/dev server was not run (no token).

### Out-of-plan files
None.

### Follow-ups
- Look in the preview build for tinted colours and crop (Ming, D138).

### Scope self-check
Only the three planned files changed; no atlas, sprite, management-screen or copy changes; no timers in PixelHead.

## Attempt 2

### Fix (review Issue 1: head drawn at 1x)
- `src/ui/portal/pixel-look-preview.ts`: new pure `headScale(box, size)`, returns 2 when `box.width * 2 <= size`, else 1. Height is ignored on purpose.
- `src/ui/checkin/PixelHead.tsx`: uses `headScale(preview, SIZE)`. Layout unchanged (`items-center`): the real head box is 16x18, so at 2x it is 32x36 and the round `overflow-hidden` box crops 2 px at the top and 2 px at the bottom. Chosen over `items-start` so hair top and chin are cropped evenly.
- `src/ui/portal/pixel-look-preview.test.ts`: test with the real frame sizes (head 16x17, hair 16x18, body anchor [0,-8], head [8,4]) asserting box 16x18 and scale 2; a second test that width 17 gives scale 1.

### Correction to the Attempt 1 browser note
The Attempt 1 claim "2x, centred and uncropped" was wrong. The Attempt 1 code chose scale 1 for the real 16x18 head (it tested max(width, height) * 2), and 2x of 16x18 cannot be uncropped in 32 px (36 px tall). With this fix the real head is drawn at 2x with 2 px cropped top and bottom.

### Browser render
Not re-run in Chromium in this attempt. The change is a scale choice only (1 to 2) and is covered by the unit test with the real frame sizes. I did not observe the 2x render with the real atlas, so crop and tinted colours remain for Ming's preview check.

### Checks
- `pnpm typecheck`, `pnpm check:layers` (1335 files, no violations), `pnpm format:check`, `pnpm test`, `pnpm build`: all exit 0.
- DB checks skipped (no DATABASE_URL, no DB change).

### Out-of-plan files / Follow-ups
None / unchanged.
