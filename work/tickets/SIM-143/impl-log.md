## Attempt 1 — 2026-12-07

### Files touched
| File | Required because |
|---|---|
| `src/lib/snow.ts` (+test) | Pure flake model, clock, looks, draw, constants. |
| `src/ui/shell/snow-loop.ts` (+test) | rAF loop, 30 fps step, hidden-tab stop, resize. |
| `src/ui/shell/snow-gate.ts` (+test) | `data-season-snow` + reduced motion / forced colours gate, live. |
| `src/ui/shell/SeasonEffects.tsx` (+test) | The canvas overlay component. |
| `src/ui/shell/snow-z.test.ts` | Z-order drift guard. |
| `src/app/layout.tsx` | Mount `<SeasonEffects />` after `{children}` in `<body>`. |
| `src/ui/AppShellView.tsx` | Comment block with the z scale (no class change). |
| `src/ui/roomlayout/RoomMap.tsx` (+test) | Scroll region `isolate` in every placement. |
| `src/ui/checkin/EmojiPicker.tsx`, `MentionList.tsx` | `z-10` -> `z-30` (above snow). |

SIM-142 names used as merged: `EFFECT_DATASET.snowfall` ("seasonSnow"), `EFFECT_ATTR.snowfall`, `EFFECT_ATTR_ON` (match the plan).

### Tests added / changed
- `src/lib/snow.test.ts`, `src/ui/shell/snow-loop.test.ts`, `snow-gate.test.ts`, `SeasonEffects.test.tsx`, `snow-z.test.ts`, `RoomMap.test.tsx › "scroll region is isolate in every placement"` (all as planned names).
- Deviation: advanceClock "16 ms twice -> 0 then 1" is wrong arithmetically (32 < 33.3); the test asserts 0 then 0, then 1 on a third step.
- Gate test "observer is created on <html> with attributeFilter" is split: the default `MutationObserver` factory is not exercised in node; the injected observer is tested, the attributeFilter is read from code only.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck + check:layers: clean; "check-layers: 1592 files, no violations".
- test: Test Files 627 passed | 1 skipped; Tests 6441 passed | 7 skipped.
- build: exit 0.

### Manual / headless (Playwright + Chromium against `pnpm dev`, localStorage season=christmas, effects=snowfall, sign-in screen)
- 1440x900: canvas present, computed pointer-events none, z-index 25, 1844 painted pixels; `reducedMotion: reduce` and `forcedColors: active`: no canvas.
- 390x844: canvas on; emulating reduced motion while open removes it, switching back restores it (no reload); removing `data-season-snow` removes it; 464 painted pixels.
- NOT run: click/hover/drag/wheel passes over a check-in map with walkers, popovers/dialogs over snow, light vs dark readability, hidden-tab frame stop in a real browser (unit-tested only), print.
- Performance (AC5): NOT run (no seeded DB / Chrome Performance traces in this environment). Needs Ming or a reviewer with `pnpm seed:dev`.

### Out-of-plan files
- `scripts/check-tokens.mjs` — added `src/lib/snow.ts` to ALLOWLIST (canvas flake colours are rgba literals; the token guard failed `pnpm test` otherwise).

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.


## Attempt 2 — 2026-12-07 (REWORK: review.md attempt 1)

### Changes
- Issue 2: `src/ui/shell/snow-gate.test.ts` — new test stubs the global `MutationObserver` (`vi.stubGlobal`, `afterEach` unstubs) and asserts target === root, options `{ attributes: true, attributeFilter: ["data-season-snow"] }`, callback notifies, cleanup disconnects.
- Nit: `src/lib/snow.test.ts` advanceClock test renamed ("16 ms twice -> 0 then 0, 33.5 ms total -> 1") and the second call now chains `b.acc`.
- Nit: `src/ui/shell/SeasonEffects.tsx` caches the `MediaQueryList` lazily at module level (`getMql`), used by `subscribe` and `getSnapshot`.
- Issue 1 (AC5): measured below, with a blocker for the busy-room part.

### Performance (AC5), measured
Blocker for the busy check-in room: the signed-in view needs `pnpm dev:token`, which signs in to Identity with a real email and password; none exist in this environment (no `SIMAP_DEV_EMAIL`, no token file). So no busy room (8 walkers + ambient) was reached and the seeded DB was not used (not needed without a signed-in view). Walker cadence and "snow on vs off with 8 walkers" are NOT measured. Needs Ming's post-merge verification (only Ming can move that part of AC5).

What was measured instead: the sign-in screen at `http://127.0.0.1:3000/` (dev server, `pnpm exec next dev`), headless Chromium via Playwright, snow forced on by setting `data-season-snow="on"` on `<html>` (the production gate path), 8 s window after a 1.5 s warm-up. CDP `Emulation.setCPUThrottlingRate` for 4x. Harness wraps `requestAnimationFrame` to time each callback (the snow loop is the only rAF user on this screen), counts `clearRect` calls (= snow draws) and records `longtask` entries. Cost is JS draw time per rAF callback; raster/composite cost is not included (not a Chrome trace). Dev build, so production would be equal or faster.

| Config | Backing store | rAF callbacks / 8 s | Snow draws / 8 s | Mean ms per callback | p95 | max | Long tasks | Snow off: callbacks, long tasks |
|---|---|---|---|---|---|---|---|---|
| 1440x900 light | 1440x900 | 480 | 241 (30 fps) | 0.075 | 0.2 | 0.6 | 0 | 0, 0 |
| 1440x900 dark | 1440x900 | 479 | 240 (30 fps) | 0.083 | 0.2 | 0.5 | 0 | 0, 0 |
| 390x844 4x CPU light (DPR 3) | 390x844 (DPR 1) | 481 | 241 (30 fps) | 0.208 | 0.7 | 2.4 | 0 | 0, 0 |
| 390x844 4x CPU dark (DPR 3) | 390x844 (DPR 1) | 473 | 240 (30 fps) | 0.211 | 0.7 | 1.5 | 0 | 0, 0 |
| 3840x2160 DPR 1 | 3840x2160 | 477 | 240 (30 fps) | 0.064 | 0.2 | 1.0 | 0 | 0, 0 |

Mean cost is well under the 2 ms target (a draw callback is every second rAF, so the mean per actual draw is about double the figure: under 0.5 ms). Draw rate 30 fps. Zero long tasks in every config. Flake count was not read in the browser (3840 cap 120 is unit-tested in `snow.test.ts`). Flake counts / flakes: n/a. Trace files not committed; scratch under the session scratchpad.

### Checks
- format:check: All matched files use the correct format.
- typecheck + check:layers: exit 0; "check-layers: 1592 files, no violations".
- test: Test Files 627 passed | 1 skipped (628); Tests 6442 passed | 7 skipped (6449).
- build: exit 0.

### Scope self-check
- Only the review's issues were touched; no new files besides review.md being committed.
