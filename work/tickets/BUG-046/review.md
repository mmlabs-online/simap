## Attempt 1 — 2026-12-29
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all files formatted
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, 2888 files, no violations
- `pnpm test` — exit 0, 12305 passed, 7 skipped (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only, no DB change)
- Regression on old code: the new `placement.test.ts` in a throwaway worktree of `origin/main` (`-t BUG-046`): 12 failed, 5 passed. The named regression test fails with `expected 6 to be less than 5`, as in impl-log.
- One-off differential fuzz (not committed): 4000 dense random rooms (`desk.single` in all rotations, 9 fixture kinds, Monitor + PC), `origin/main` against the branch.
  - No fixture in front of a sitter failed to cover it, and the idle-on mask always agreed with the depth rule.
  - No seat thing changed order against a sitter, and no new wrong order between sitters.
  - 176 overlapping furniture pairs changed order (Issue 1), and in 9 cases an item behind a sitter was painted over it (largest box overlap 64 px²). These are bounding-box counts, so not all are visible.

### Acceptance criteria
- [x] Regression test fails before, passes after — evidence: `BUG-046: a tall item in front of a seated character covers it (idle off and on)`, runs above
- [x] Partly hidden by a tall item in front, idle on and off, four facings; an item behind does not cover — evidence: the four-facings, `scene.tet`, two-rows and "item behind" tests; the fuzz; after screenshots. The 9 small cases above come from the same move as Issue 1.
- [ ] Own chair and desk, vertical sofa and side-by-side seats look as before — FAILED for a chair in front of a covering item, see Issue 1. The sofa, side-by-side and golden tests pass.
- [x] VIS-05 bar holds — evidence: see "VIS-05" below
- [x] Checks pass, before/after screenshots of `/dev/tet-decor` exist and were viewed (the PR body is still to be written)

### Deviation from plan step 3: accepted
- **Justified.** `rejected-default-layout-plan-step-3.png` shows 8 of 12 people cut down to hair in the default layout. The plan's "a few pixels" assumption was wrong, and following it would have broken criterion 3.
- **Ticket criteria.** They ask for *tall items* in front to cover, and that works. The deviation itself breaks none of them; Issue 1 is a sorting side effect.
- **PRE-09 Drawing.** Only partly met: "a character behind a desk ... is partly hidden by it" is still not true for a neighbour's desk. In the default layout people are still painted over the next row's desk and monitor (`after-default-layout-tall-items.png`). That looks wrong if read literally, but it is the same as on `main`, so it is not a regression. The PR must tell Ming, and it stays a follow-up.

### VIS-05
Acceptable. My median on a synthetic 105-seat room with 15 tall plants: idle on 3.1 -> 3.6 ms, idle off 3.2 -> 3.8 ms (impl-log: 4.2 -> 5.3 and 3.8 -> 5.7). `buildDrawList` runs inside `useMemo` (`RoomMap.tsx:601`, `BusyRoomDemo.tsx:40`), on data changes and not per frame, and stays well inside a 16.7 ms frame. I did not repeat the browser frame-time readings; those are the implementer's.

### Issues
#### Issue 1 — 🔴 blocker — correctness (regression, idle animation off)
- **Where**: `src/lib/sprites/seated-cover.ts`, `placeSitters`, the `for (const o of covering)` loop
- **Expected**: moving a covering item after the sitter never puts it over furniture that stands in front of that item. On `main` the chair below is drawn over the plant.
- **Actual**: `under` can push the sitter's key past later rows (a sideways neighbour desk that overlaps the sitter's box by a few px is enough). The covering item then moves to `key + 0.25` and jumps over things in front of it. Repro, all `desk.single`, all occupied, no `idle`: a (4,3) rot 0; b (4,7) rot 180; c (5,5) rot 90; `plant.large` at (4,5). The planter (row 5) is painted over the backrest of b's chair (row 6), which disappears. Order on `main`: `plant.large`, ..., `chair.office.s`; on the branch: `chair.office.s`, `desk.single.e`, a's avatar, `plant.large`.
- **Fix instruction**:
  1. When a covering item `o` moves to `next`, also move the things in front of it that it would jump over. Go through `seatThings` and `others` in `i` order; for each non-wall `t` with `o.i < t.i <= next` and `t.baseY > o.baseY` whose box meets `o` or an already moved `t`, set `placed` to `{ key: max(next, existing key), row: seat.chairY }`. Equal keys keep emission order through the final `a.i - b.i`.
  2. I prototyped exactly this: the repro is drawn correctly and all 159 tests in `placement.test.ts` and `placement.golden.test.ts` pass. Trade-off: the moved thing may clip a few px of the covered sitter's shadow or feet (largest box overlap in the fuzz 84 px²), which is acceptable. Small flips between items on the same row remain and are also acceptable.
  3. Add the repro as a test: `plant.large` is after a's avatar ops and before `chair.office.s`, and b's avatar is after its chair.

### Rules (CLAUDE.md)
No violations found. R1: `seated-cover.ts` is pure `src/lib` code. R4: all changed files are in the plan. No High path.

### Blockers from review agents
None (no trigger matched).

### Nits (do not block)
- `seated-cover.ts:2-3`: the header says everything covers "except its own seat's things"; the rule now excludes every seat's things.
- `idle.ts:49`: the comment "a seat facing the viewer carries its desk as mask" is now incomplete.

### Follow-ups (out of scope)
- Ming to decide: should a neighbour's desk partly hide a seated person (PRE-09 literal), through wider default rows or art-aware masking? Otherwise amend the PRE-09 wording.
- Already on `main`: when no sitter is covered, overlapping sitters are drawn in layout order, not row order.

## Attempt 2 — 2026-12-29
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all files formatted
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, 2888 files, no violations
- `pnpm test` — exit 0, 12307 passed, 7 skipped (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only, no DB change)
- One-off pixel comparison (not committed), idle off: `origin/main` against the branch, each room painted from the real atlas, with the topmost op per pixel compared. Every room passes `checkLayoutRules`, so an Admin can save it (this includes no chair on another item). `desk.single` in all rotations, Monitor + PC, all occupied. Run 1: 5000 rooms of 9x10. Run 2: 8000 denser rooms of 7x9 with more item kinds.

### Attempt 1, Issue 1: fixed
The repro test exists, impl-log shows it failing before the fix, and it passes in my run. The rule behind it (no thing over an overlapping one on a lower row) also held in every generated room.

### `keepOrder`
- **Termination**: safe on any input. It is two bounded loops and each op is spliced at most once. One pass is enough, because ops only move right and are handled in their old order.
- **Cost**: quadratic, on data changes only (`useMemo`). Median `buildDrawList`, main -> branch: 105 seats + 60 items 6.5 -> 11.2 ms; 64x64 room with 485 seats + 1186 items 29 -> 147 ms. Acceptable.
- **Correctness**: wrong for things on one depth line, see Issue 1.

### The three impl-log counts, judged on pixels
| Case | Rooms, run 1 / run 2 | Visible? |
|---|---|---|
| Same row: a desk painted over its own monitor and keyboard | 17 / 78 | **Yes, regression.** 546 px or more in almost every case: the monitor and keyboard disappear |
| Chair painted over its own sitter | 1 / 0 | **Yes, regression.** 211 px: only the feet are left |
| Neighbour's desk painted over a sitter | 3 / 7 | **Yes, regression.** 128-132 px: the person is cut to hair, the same look that led to the plan step 3 deviation |
| Same row: a covering item against a chair or desk edge | 55 / 170 | No. Nearly all under 50 px, and either order is plausible; acceptable. The largest (202 px, one room, not viewed) drops to 70 px with the fix below |
| Own desk over a sideways sitter; item on the chair row over a sitter | 0 / 0 found in rooms that can be saved | No |

### Acceptance criteria
- [x] Regression test fails before, passes after — evidence: as in attempt 1, still passing
- [x] Partly hidden by a tall item in front, idle on and off, four facings; an item behind does not cover — evidence: tests, and no "item behind over a person" pixel in either run
- [ ] Own chair and desk, vertical sofa and side-by-side seats look as before — FAILED, see Issue 1
- [x] VIS-05 bar holds — evidence: cost above; the browser frame times are the implementer's from attempt 1
- [x] Checks pass; before/after screenshots of `/dev/tet-decor` exist (the PR body is still to be written)

### Issues
#### Issue 1 — 🔴 blocker — correctness (regression, idle animation off)
- **Where**: `src/lib/sprites/seated-cover.ts:113` (`meeting(seatThings, ops, 0)`), `:99` (`covering`) and `:145` (`keepOrder`, `chain[a].baseY < baseY`)
- **Expected**: as on `main`, a desk is under its own devices, a chair is under its sitter, and a neighbour's desk does not hide a person.
- **Actual**: three small layouts that can be saved go wrong (all `desk.single`, Monitor + PC, all occupied, no `idle`):
  - **A**: a (0,0) rot 0; b (1,2) rot 90; `plant.large` (0,2). b's desk is painted over b's monitor and keyboard. Order ends `device.monitor.e`, avatars, `plant.large`, `desk.single.e`.
  - **B**: a (3,8) rot 0; b (2,6) rot 0; c (1,8) rot 270; `plant.tall` (2,8). a's chair is painted over a, and c's desk over c's monitor.
  - **C**: a (5,5) rot 0; b (5,7) rot 90; `plant.small` (4,7). b's desk is painted over a and over b's monitor.
- **Cause**: art overhangs its tile by 1-3 px. In A and B a neighbour's desk grazes the sitter's box, which pushes the sitter's key past that desk; in C the plant grazes the sitter, who sits over b's desk. The plant then moves behind the desk in the list, and `keepOrder` moves the desk after the plant without its devices (same line = tie) or the sitter who was above it.
- **Fix instruction** (prototyped):
  1. In `placeSitters`, ignore grazes: a named constant of 4 px, passed as `-GRAZE` for `grow` in both `coveringOps(others, s.seat, tile, s.ops, -GRAZE)` and `meeting(seatThings, ops, -GRAZE)`. Leave the idle-on call in `placement.ts` as it is.
  2. In `keepOrder`, the tie exemption must not apply to two things of one seat: also keep the order when the lines are equal and both items have the same seat id (`item.id` up to the first `:`; add the optional `item` to `Ordered`, `standing` already carries it). Alone this does not fix C; it is a safeguard for wider art.
  3. Result with both: all three rows marked as regressions drop to 0 rooms in run 2, the pixels where an item covers a person are unchanged (331,952), and `placement`, `placement.golden` and `placement-custom` tests pass (171). Step 1 alone also gives 0 in both runs.
  4. Add A, B and C as tests: each desk before its own monitor, each avatar after its own chair, in C a's avatar after b's desk, and in A and B the plant after a's or b's avatar (the person above the plant).
  5. In the generated-rooms test, keep only layouts that pass `checkLayoutRules`, and also fail when two overlapping things of one seat swap.

### Rules (CLAUDE.md)
No violations found. `idle.ts` is outside the plan but is a comment asked for in attempt 1 and justified in impl-log.

### Blockers from review agents
None (no trigger matched).

### Nits (do not block)
- `keepOrder` calls `sorted.indexOf` inside the inner loop; only worth changing if large rooms feel slow.

### Follow-ups (out of scope)
- Unchanged from attempt 1 (neighbour's desk and PRE-09 wording for Ming; sitter order in rooms where nothing is covered).
