## Attempt 1 — 2026-12-07
Verdict: PASS

Scope reviewed: `git diff origin/main...HEAD -- . ':!work'` (16 files) and the GAME-029 ticket folder. AC2 is out of scope (split to GAME-034 under the approved Q1 default, D155).

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format." (1729 files).
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1625 files, no violations".
- `pnpm test`: exit 0, "Test Files 641 passed | 1 skipped (642); Tests 6660 passed | 7 skipped (6667)". This matches impl-log.
- `pnpm build`: exit 0. Extra check: `pnpm check:dev-bundle` reports "no dev-token strings in .next/static".
- `pnpm test:db`: not run. CI-only, and no schema or server change is in this diff.

### Acceptance criteria
- [x] AC1: a character behind a desk or sofa is partly hidden by it, and one in front covers it. Evidence:
  - `depth.test.ts`: the `masksFor` cases cover behind, in front, same row, fractional y, no overlap, the 2-deep sofa with wall rows, and a custom image. Also covered: `characterPainter`, `sortPainters`, and the three `layerPainters` cases.
  - `placement.test.ts` › "buildDrawList depth (GAME-029)": 8 cases.
  - `paint.test.ts` › "paintWalkers depth options (GAME-029)": erasing an image by its silhouette, or by its box when the image is not loaded.
  - Code read: `masksFor` (`src/lib/sprites/depth.ts`) uses a strict `baseY > feetY` with rect overlap. `WalkLayer.tsx` `draw()` now uses `layerPainters`.
- [x] AC3: tags, bubbles, seat overlays and the time tint stay above characters. Evidence:
  - `paint.test.ts` › "draws top ops after every painter with source-atop, then restores source-over".
  - `placement.test.ts` › "top holds the mine outline and state overlay frames, not screen ops".
  - The `RoomMap.tsx` DOM order is unchanged: the diff touches only the `buildDrawList` args and the `WalkLayer` props, and the tint div and `SeatOverlay` still come after `WalkLayer`.
- [x] AC4: 8 walkers plus ambient on a large room keep the VIS-05 bar. Evidence: the impl-log table. On a 64x48 room with 105 present seats, p95 is 16.8 ms at both 1x and 2x, and frames over 20 ms are 1.0 % at 1x and 4.2 % at 2x. The bar is Q3: p95 at most 20 ms and at most 5 % over 20 ms. The run used headless software rendering, and the 2x figure is close to the limit. The plan's Ming re-run on desktop Chrome stays listed below.
- AC2: out of scope (GAME-034).

### Ming verification after merge
- Open `pnpm dev` → `/dev/roommap-busy`. Wait 10 s at 1x and 10 s at 2x in desktop Chrome, then compare the readout with the Q3 bar. The 2x headless run was at 4.2 % against a 5 % limit.
- In a real check-in room, walk the own character around desks, a sofa and a wall at 1x and 2x. Look for clipping artefacts beside wide furniture and custom images.

### Issues
None.

### Scope
Every changed file is on the plan's file list. One file is not: `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap`, which is justified under impl-log "Out-of-plan files". I checked that its diff only adds `baseY` to the ambient lines. No High path is touched.

### Rules (CLAUDE.md)
No violations found.
- R1: the new logic is in `src/lib/sprites/depth.ts`, and `check:layers` passes.
- The dev page uses the same NODE_ENV guard and dynamic import as `/dev/roommap`.
- The `placement.ts` → `depth.ts` import is type-only, so the import cycle does not exist at runtime.
- R5: new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- `frameStats` and `pruneWindow` in `src/app/dev/roommap-busy/busy-fixture.ts` have no unit test. They are dev-only measurement helpers.
- The readout measures rAF intervals, not paint time per frame. That is enough for "stays smooth", but on a fast machine it can hide paint cost.
- Visible change: `top` now draws the "mine" outline and the state frames over idle sitters too, including the own idle sitter. Before, the idle overlay canvas drew over them. This is what AC3 asks for, but Ming may notice it during the visual check.

### Follow-ups (out of scope)
- GAME-034 (AC2: away-from-seat look, tag and bubble follow the character).
- A perf ticket with dirty-rect repaint and a `MAX_WALKERS` review, only if Ming's desktop measurement misses the bar.
