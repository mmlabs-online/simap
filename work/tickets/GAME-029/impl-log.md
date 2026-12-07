## Attempt 1 — 2026-12-07

Scope: slice 1 of the plan (depth sorting, AC1, AC3, AC4 measurement). AC2 (away-from-seat look) is deferred to the follow-up under the approved Q1 default (D155).

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/depth.ts` (new) | AC1: pure depth rule (`opsRect`, `masksFor`, `characterPainter`, `sortPainters`, `layerPainters`); reusable by GAME-032 |
| `src/lib/sprites/depth.test.ts` (new) | R5, AC1 |
| `src/lib/sprites/placement.ts` | `art.depth` flag: returns `occluders` and `top`; `AmbientItem.baseY`; seat `deskBase`; `ordered` keeps each item's row |
| `src/lib/sprites/placement.test.ts` | New describe "buildDrawList depth (GAME-029)"; ambient expectation gains `baseY` |
| `src/lib/sprites/idle.ts` | `idlePainters` adds `id` and `baseY` |
| `src/lib/sprites/idle.test.ts` | painter `id`/`baseY` expectations |
| `src/lib/sprites/ambient.ts` | `ambientPainters` adds `id` and `baseY` |
| `src/lib/sprites/ambient.test.ts` | fixtures and expectations carry `baseY`, `id` |
| `src/ui/roomlayout/paint.ts` | `drawOutline` extracted; `eraseMask` erases a loaded image by silhouette (box fallback); `paintWalkers` takes `{ top, images }` and draws `top` with `source-atop` |
| `src/ui/roomlayout/paint.test.ts` | New describe "paintWalkers depth options (GAME-029)"; one ambient fixture gains `baseY` |
| `src/ui/roomlayout/WalkLayer.tsx` | Props `occluders`, `top`, `images`; `draw()` uses `layerPainters` (replaces the fixed order and the old ordering comment) |
| `src/ui/roomlayout/RoomMap.tsx` | `depth: presenceView !== undefined`; passes `occluders`, `top`, `images` to `WalkLayer` |
| `src/app/dev/roommap-busy/page.tsx` (new) | Dev-only route, NODE_ENV guard like `/dev/roommap` |
| `src/app/dev/roommap-busy/BusyRoomDemo.tsx` (new) | AC4: 8 looping walkers, one own character, idle and ambient on all seats, 1x/2x buttons, frame readout |
| `src/app/dev/roommap-busy/busy-fixture.ts` (new) | Generated 64 x 48 room (105 desks, wall run, sofas, mugs, plants), and the readout stats helpers |

### Tests added / changed
- `depth.test.ts` › opsRect; masksFor (behind a desk, in front, same row, fractional y, no overlap, 2-deep sofa and wall rows, custom image); characterPainter; sortPainters; layerPainters (walker vs idle seat both sides, monitor pulse after the idle seat, own sorted by depth)
- `placement.test.ts` › "buildDrawList depth (GAME-029)": no fields without the flag (ops identical), desk and device baseY, floor/shadow/screen/outline never occluders, wall fixture, static seated character at its chair row (both facings; none when idle), custom image, `top` contents, ambient baseY
- `paint.test.ts` › "paintWalkers depth options (GAME-029)": image silhouette vs box erase, `top` drawn after painters with source-atop then source-over restored, no source-atop without `top`
- `idle.test.ts`, `ambient.test.ts`: `id` and `baseY`
- Existing `paintRoom mine highlight` tests pass unchanged after the `drawOutline` extraction.

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0; `pnpm check:layers`: "check-layers: 1625 files, no violations"
- format:check: "All matched files use the correct format."
- test: `Test Files 641 passed | 1 skipped (642); Tests 6660 passed | 7 skipped (6667)`
- build: `pnpm build` exit 0; `pnpm check:dev-bundle`: "no dev-token strings in .next/static" (the busy page reuses the roommap fixture marker, so the check covers it)

### AC4 measurement (VIS-05 bar, Q3: p95 at most 20 ms, at most 5 % of frames over 20 ms, 10 s window)
Measured with Playwright + headless Chromium (software rendering, 1400x900 viewport, 60 Hz rAF) against `next dev` on `/dev/roommap-busy`: 64 x 48 tile room, 105 present seats (idle typing and blinking, screen pulses, steam), 8 walkers looping, one own character.

| Zoom | Frames in 10 s | p50 | p95 | Frames over 20 ms |
|---|---|---|---|---|
| 1x | 589 | 16.7 ms | 16.8 ms | 1.0 % |
| 2x | 577 | 16.7 ms | 16.8 ms | 4.2 % |

Both are inside the Q3 bar (2x is close to the 5 % limit; headless software rendering is noisy). No console errors. A screenshot showed sofas, desks, sitters on both sides and walkers drawn correctly. Not measured: a real GPU-composited desktop Chrome and CPU throttling. Ming can re-run on `pnpm dev` -> `/dev/roommap-busy` (see plan, "Ming verification").

### Out-of-plan files
- `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap` — `AmbientItem` gained `baseY` (required by the plan), so the 16 ambient lines of the golden snapshot changed. Updated with `vitest -u`; the diff is only those `baseY` additions.
- Deviation: the busy room is 64 x 48 (validator grid cap is 64 per side; 64 x 64 at 2x would sit exactly on the canvas area limit of 16,777,216 px, so 48 rows were used).

### Follow-ups (noticed, not done)
- AC2 (away-from-seat look, tag and bubble follow the character) as the proposed GAME-034.
- The monitor pulse of a north-facing sitter now paints under the sitter's head (depth order), as noted in the plan.
- `MAX_WALKERS` and dirty-rect repaint untouched (Q2: measure first; the bar holds).

### Scope self-check
- Could the diff be smaller? No: each file is on the plan list; the golden snapshot update follows from the planned `baseY` field.
- Diff size: about +480 / -45 lines excluding new test files and the dev page (see `git diff --stat`).
