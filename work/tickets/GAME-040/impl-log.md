# Impl log — GAME-040

## Attempt 1 (2026-12-17)

### Files touched
- `src/lib/sprites/pet.ts` (new): OQ-253 rest rule, pet ops, sleep timer, zzz glyph. Required: plan.
- `src/lib/sprites/pet.test.ts` (new): unit tests (AC1, AC3).
- `src/lib/sprites/placement.ts`: `art.pets`, `DrawList.pets`, rest tiles via `walkGrid().free`, static pet ops in the row-sorted loop plus `occluders`.
- `src/lib/sprites/placement.test.ts`: pet cases (editor path, golden safety, idle, static, away/vacant, seats equal).
- `src/lib/sprites/depth.ts`, `depth.test.ts`: `petPainters` (+ zzz painter), `sortPainters` pet rank 0, `layerPainters` `pets`/`since`.
- `src/lib/sprites/idle.ts`, `idle.test.ts`: `petFrameKey`.
- `src/ui/roomlayout/WalkLayer.tsx`: `pets` prop, client-only `since` ref (memory, D78), `timerKey`, `ticking`.
- `src/ui/roomlayout/paint.ts`, `paint.test.ts`: `pixel` op for the zzz.
- `src/ui/roomlayout/RoomMap.tsx`: `pets: presenceView !== undefined`, `pets` prop.
- `src/app/dev/roommap-busy/busy-fixture.ts`, `BusyRoomDemo.tsx`: pets on every seat, flag and prop.

### Coordination (GAME-043)
Frames are keyed on the `SeatView.pet` draw key string (`<key>.sit.<d>`, `<key>.sleep`, `pet.shadow`); no builtin id is used outside the busy fixture. A key without frames draws nothing (tested with `pet.u-none-1`).

### Tests added
pet.test.ts (16), placement.test.ts (7 pet cases), depth.test.ts (6), idle.test.ts (3), paint.test.ts (1). Goldens untouched and passing.

### Check results
- `pnpm format:check`: all matched files use the correct format.
- `pnpm typecheck`: ok. `pnpm check:layers`: 2478 files, no violations.
- `pnpm test`: Test Files 978 passed | 1 skipped; Tests 10156 passed | 7 skipped.
- `pnpm build`: ok.

### Not run
- AC4 browser measurement of `/dev/roommap-busy` (before/after "over 20 ms" share) and the local visual check (sleep after 60 s, reduced motion, editor): no browser in this environment. Left for the reviewer / Ming.

### Out-of-plan files
None.

### Follow-ups
- Pets of characters away from their seat and the "behind" rest at sit spots: GAME-041 (Decision 5). `restTiles` takes any anchor.
- The busy-fixture seat ids' member id is `sub-<seatId>`, so rest order there follows seat ids.

### Scope self-check
Only plan files changed; no fetch, storage, cookie or route code added; `MAX_WALKERS` untouched.
