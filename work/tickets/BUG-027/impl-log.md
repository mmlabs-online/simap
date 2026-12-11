## Attempt 1 — 2026-12-11

### Files touched
| File | Required because |
|---|---|
| src/ui/checkin/ImageMessage.tsx | Fix: outer wrapper keeps px width + max-w-full + aspect-ratio; placeholder, unavailable box and button are w-full + aspect-ratio, no fixed height |
| src/lib/chat/image-fit.ts | New pure helper thumbBox (capped width + "W / H" aspect ratio); thumbSize unchanged |
| src/lib/chat/image-fit.test.ts | thumbBox cases |
| src/ui/checkin/ImageMessage.test.tsx | Regression test; two existing assertions updated from fixed height to aspect-ratio |

### Tests added / changed
- ImageMessage.test.tsx > "box scales down: width-relative max-width and aspect-ratio, no fixed height" (regression, written first)
- ImageMessage.test.tsx > "keeps the final-size box before load" (new); "a ready image is a labelled button..." (assertion updated)
- image-fit.test.ts > thumbBox (5 cases)
- Regression test failed before the fix: with only the tests changed, 3 failed | 1 passed in ImageMessage.test.tsx (the regression test, "keeps the final-size box before load", and the updated ready-button test); they pass after the fix.

### Browser check (not committed)
Harness copy and script: /tmp/claude-0/s/326781126509/scratchpad/b027 (main.tsx, bug027.mjs, vite.config.mjs); Vite on 127.0.0.1:5199, killed at the end. Real RoomChat in a 250 px wide panel, 6 boxes: others 1600x800, own 600x1200 portrait, own 1600x800, own 1x5000, others slow 800x400 (placeholder, then loaded), others unavailable (null bytes). Numbers are px; "over" = box right edge minus the bubble/column/panel right edge (positive = overflow).
- Before the fix (250 px panel): others 1600x800 box 240x120, over bubble +55, over panel +51; own 1600x800 box 240x120, over bubble +83, into the avatar column (overlap = true), over panel +27; placeholder (others) 240x120 over +55; unavailable box 240x180 over +55. Portrait and 1x5000 boxes fit (-5).
- After the fix (250 px panel): all 6 boxes over bubble -5, over column -5, over panel <= -9, no avatar-column or time overlap, ratio exact (2.000 / 0.500 / 1.333); widths 180x90 (others), 152x76 (own, narrower bubble), 120x240, 1x240, unavailable 180x135. No horizontal scroll, no page errors.
- No jump: slow placeholder 180x90 -> loaded button 180x90 (same rect size).
- Wide panel (480 px): 1600x800 box exactly 240x120 (cap kept), 240x180 unavailable, 120x240 portrait, all over bubble -5, no overlaps.
- Screenshots (deviceScaleFactor 2, after the fix): /tmp/claude-0/s/326781126509/scratchpad/b027/after-250-loaded.png, /tmp/claude-0/s/326781126509/scratchpad/b027/after-250-loading.png, /tmp/claude-0/s/326781126509/scratchpad/b027/after-480-loaded.png, /tmp/claude-0/s/326781126509/scratchpad/b027/after-480-loading.png. Before (dsf 1): /tmp/claude-0/s/326781126509/scratchpad/b027/before-250-loaded.png, /tmp/claude-0/s/326781126509/scratchpad/b027/before-250-loading.png.

### Checks (actual output summary)
- typecheck: exit 0 (next typegen + tsc; removed a stale .next/dev first)
- check:layers: 2214 files, no violations
- format:check: All matched files use the correct format.
- test: Test Files 871 passed | 1 skipped (872); Tests 8949 passed | 7 skipped
- build: exit 0

### Out-of-plan files
- src/ui/checkin/RoomChat.test.tsx: two existing assertions (lines 484, 489) expected the old fixed `width:240px;height:120px`; changed to `width:240px;aspect-ratio:240 / 120`. Needed to keep `pnpm test` green.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see git show --stat
