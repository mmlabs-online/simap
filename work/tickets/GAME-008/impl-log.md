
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
- Look in the preview build for tinted colours and crop (Ming, D132).

### Scope self-check
Only the three planned files changed; no atlas, sprite, management-screen or copy changes; no timers in PixelHead.
