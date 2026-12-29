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

## Attempt 3 — 2026-12-29
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all files formatted
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, 2888 files, no violations
- `pnpm test` — exit 0, 12310 passed, 7 skipped (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only, no DB change)
- One-off painted-pixel comparison with `origin/main` (new harness and seed, not committed), idle off, all seats occupied, Monitor + PC, every room passes `checkLayoutRules`:
  - `sparse`: 5000 rooms 9x10, 23165 seats, 10 item kinds
  - `dense`: 8000 rooms 7x9, 39694 seats, all 78 library fixtures
  - `rows`: 6000 rooms 13x11, 83796 seats, desks in straight rows 2 or 3 tiles apart, all fixtures
  - Plus one fixture at every allowed place and rotation in 8 ordinary desk arrangements (about 105,000 rooms).
- With idle on, the static draw list equals `main` in all 1900 rooms sampled.

### Attempt 2, Issue 1: fixed
- A and B: the only pixels that change against `main` are the plant over the person behind it (159 and 27 px). C is identical to `main`.
- No desk over its own devices, chair over its own sitter, neighbour's desk over a person, or item behind over a person in the three random runs.

### Leftovers named in impl-log, judged
| Case | Verdict | Evidence | How likely |
|---|---|---|---|
| `screen.projector` hides a neighbour's chair (up to 576 px) | **Acceptable, not a blocker** | In the cases viewed the screen stands on that chair's own tile (allowed, the screen does not block), so there is no correct depth order. `main` already draws it both ways: with one seat facing the viewer and one screen, most of the chair is hidden (372 of 948 px left) when the screen's left tile is the chair's, and it is fully visible when its right tile is. The person behind is covered correctly. | Low. 20 of 6000 `rows` rooms, 11 of 8000 `dense` (7 of them 50 px or more), 0 `sparse`. With one screen it needs back-to-back desks with the chairs one row apart (6 placements); the other 7 arrangements have none of 50 px or more. Idle off only. |
| `window.double` over the chair, desk or devices of a seat it stands in front of | **Correct** for things on a row behind it: a wall in front hides them (PRE-09, plan step 6); `main` was wrong. **Acceptable** for a PC on its own row (up to 158 px): in the case viewed the window stands on the PC's tile, a tie. | Images viewed: the window covers the shadow, feet and chair base of the person above it | Chair: 13 of 8000 `dense`, 9 of 6000 `rows` (under 50 px). PC on its row: 8 of 8000 `dense`, 0 `rows`. A window right below a chair is plausible and looks right; a window on a PC's tile is not a normal room. |
| Other same-row swaps (e.g. `kiosk.lottery` and a projector side by side) | Acceptable | Ties; one room per pair when 50 px or more. Desk edges: 39 px at most. | Very low |

### Acceptance criteria
- [x] Regression test fails before, passes after — evidence: as in attempt 1, still passing; the attempt 3 tests are shown failing first in impl-log
- [x] Partly hidden by a tall item in front, idle on and off, four facings; an item behind does not cover — evidence: tests and the comparison above
- [ ] Own chair and desk, vertical sofa and side-by-side seats look as before — FAILED: a person behind their own desk can lose their hair, see Issue 1
- [x] VIS-05 bar holds — evidence: attempt 2 measurements; no new per-frame work
- [x] Checks pass; before/after screenshots of `/dev/tet-decor` exist (the PR body is still to be written)

### Issues
#### Issue 1 — 🔴 blocker — correctness (regression, idle animation off)
- **Where**: `src/lib/sprites/placement.ts`, the `behindDesk.push` line, with `keepOrder` in `src/lib/sprites/seated-cover.ts`
- **Expected**: a character's own layers keep their order: shadow, body, shirt, head, hair.
- **Actual**: the order is reversed, so the head is painted over the hair and the person looks bald. Repro (passes `checkLayoutRules`, both occupied, no `idle`): a `desk.single` (3,5) rot 180; b `desk.single` (5,3) rot 270; `screen.projector` (3,4) rot 0. `main`: `shadow, body, shirt, head, hair`. Branch: `hair, head, shirt, body, shadow`. 130 px change; seen in the rendered image.
- **Cause**: the layers of a person behind a desk share one depth line and are pushed without `item`, so `oneSeat` is false and they count as ties. When an item jumps over them, `keepOrder` puts each layer right after that item, one by one, which reverses them.
- **Not new in attempt 3**: attempt 2 has it too (4 `dense` rooms) and I missed it then. It is not one of the leftovers in impl-log.
- **How likely**: low. 3 of 8000 `dense` rooms (1 of 50 px or more), 0 in `sparse` and `rows`. `cabinet.filing`, `plant.small` and `chair.public` can also change the layer order, but only the projector put the head over the hair in a search over two seats and one item. It blocks by the attempt 2 standard (chair over its sitter, 1 room in 13000): it is plainly wrong, `main` is right, and unlike the projector case there is no trade-off.
- **Fix instruction** (prototyped):
  1. `behindDesk.push({ op, baseY: chairBase.get(group!)! + 1, item });` — `item` belongs to the same seat, so `oneSeat` keeps the layers in order. No other change.
  2. Result: 0 rooms with a changed layer order in all three runs, no pixel changed in rooms where the defect is not visible, and the 174 `placement*` tests pass.
  3. Add the repro as a test: a's avatar ops are in the same relative order as with a alone in the room. In the generated-rooms test, also fail when the avatar ops of one seat change their relative order. The random rooms may not hit the case; the repro test must fail without the fix.

### Rules (CLAUDE.md)
No violations found. No High path, no new out-of-plan file.

### Blockers from review agents
None (no trigger matched).

### Nits (do not block)
- `Ordered` in `seated-cover.ts`: the comment should say that a character behind its desk carries an item of its seat.

### Follow-ups (out of scope)
- Unchanged (neighbour's desk and PRE-09 wording for Ming; sitter order in rooms where nothing is covered).
- A projector on a chair's tile could be refused or warned about in the editor instead of solved by draw order.

## Attempt 4 — 2026-12-29
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all files formatted
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, 2900 files, no violations
- `pnpm test` — exit 0, 12411 passed, 7 skipped (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only, no DB change)
- The attempt 4 tests on the attempt 3 code: the layer-order and mug tests fail. The third (papers over a PC) passes there; it guards against a narrower prop rule, as impl-log says.
- One-off painted-pixel comparison with `origin/main` (not committed); every room passes `checkLayoutRules`, all rotations:
  - Random, idle off: 76000 rooms (2 seeds; `sparse`, `dense`, `rows` as in attempt 3), all 78 fixtures, props on hosts, six device mixes, some paired-desk, desk-only and chair-only seats; half of them with static pets.
  - Random, idle on for some members and off for others: 9500 rooms. Idle on for everybody, with the overlay painters and masks: 2000 rooms.
  - Exhaustive, idle off: 2,083,756 rooms with two `desk.single` seats and one fixture; 104,490 with one seat, one item and a mug or papers.
- `/dev/tet-decor` and `/dev/tet-scene`: new screenshots are byte-identical to the two `after-*` files.

### Attempt 3, Issue 1: fixed
The one-line fix is as asked and the repro test is valid. No room changed the order of a person's own layers.

### The prop rule in `keepOrder`: accepted
- **Real**: on the attempt 3 code the item is painted over the mug or papers on it in 100 of the 104,490 rooms (up to 709 px); `main` is right. An item with a mug right below a sideways chair is enough, so this was likelier than Issue 1.
- **Correct**: 0 of those rooms now, and no pixel of a prop is lost in the random rooms.
- **Minimal**: one condition. A prop is always emitted after what it ties with, so keeping that order is safe; device ids contain `:`, fixture ids do not.

### Issues
#### Issue 1 — 🔴 blocker — correctness (regression, idle animation off)
- **Where**: `src/lib/sprites/seated-cover.ts`, `placeSitters`
- **Expected**: on one row the character is in front of the item (`masksFor`, `depth.ts`), as on `main` and with idle on.
- **Actual**: a `screen.projector` that moves to cover the person behind it is also painted over a person sitting on its own row. Only the hands and feet are left. Repro (both occupied, Monitor + PC, no `idle`, room 6x5): a `desk.single` (3,2) rot 0; b `desk.single` (1,2) rot 90; `screen.projector` (2,3) rot 180. 202 px of a are hidden; seen in the rendered image.
- **Cause**: b's desk pushes b's key, and with it the screen, past a's key. `keepOrder` protects people behind their desks (`behindDesk`, line + 1) but not the other sitters, who are not in `chain`.
- **Not new in attempt 4**: attempt 3 has it too. I accepted the projector over the *chair* there and missed the person on that chair.
- **How likely**: very low. 1 of 76000 random rooms and 4 of 2,083,756 exhaustive ones. It needs a projector standing on an occupied chair's tile, a sideways neighbour behind its other tile, and idle off. It blocks by the standard of attempts 2 and 3: a person is plainly hidden, `main` is right, and there is no trade-off.
- **Fix instruction** (prototyped), in `placeSitters`:
  1. Before the main loop: `covered.sort((a, b) => a.seat.chairY - b.seat.chairY);` so that a thing on a sitter's row or behind it is already in place.
  2. Right after `key = Math.max(first, ...) - 0.5;`:
     ```ts
     const level = others.filter((o) => placed.has(o.op) && o.baseY <= (seat.chairY + 1) * tile);
     key = Math.max(key, ...meeting(level, ops, 0).map((o) => placed.get(o.op)!.key));
     ```
     On equal keys the existing `row` tie-break puts the sitter after the thing.
  3. Result: 0 rooms in both the random and the exhaustive runs, every other count below unchanged, and the 177 `placement*` tests pass.
  4. Add the repro as a test: a's avatar ops come after `screen.projector`, and b's before it.

### Every other class of difference found (idle off), none blocking
Counts are rooms: random (of 76000) / exhaustive (of 2,083,756).

| Difference from `main` | Rooms | Largest | Verdict and likelihood in a real layout |
|---|---|---|---|
| Item in front over a person | many | — | The fix |
| `screen.projector` over a chair, same row | 76 / 20 | 904 px | Accepted in attempt 3: the screen stands on the chair's tile. Low |
| `window.double` over a PC, same row | 20 / 310 | 316 px (two PCs) | Accepted in attempt 3 (a tie). Viewed: a window right below two people sitting back to back hides most of both PCs. Low: a window inside the room |
| `window.double` over a chair, desk or device on a row behind it | about 100 / 648 | 243 px | Correct: the window is in front. Low |
| `window.double` over `decor.xmas.snowqueen` behind it | 1 / not covered | 214 px | Correct |
| Two fixtures on one row swap (projector and sofa; santa and label) | 2 / not covered | 751 px | Tie, items sharing a tile. Very low |
| Cabinet, kiosk, projector, plant, public chair and similar over a desk edge, same row | 307 / 1788 | 71 px | Tie. The 50 px or more cases (1 / 8) were viewed for one cabinet and one kiosk room: 2-3 px strips along the desk. Common but hardly visible |
| Same-row items over a device or chair edge | about 20 / 8 | 11 px | Not visible |
| Neighbour's person or device over a person, row in front | about 50 / 0 | 25 px | Not visible; the order by row is right |

Static pets and their shadows: no difference except where an item in front covers a person. Custom images were not rendered; they follow the same order rules.

**Idle on**: the static list equals `main` in all 2000 rooms. The only change of 50 px or more is an item in front over a person.

### Acceptance criteria
- [x] Regression test fails before, passes after — evidence: as in attempt 1, still passing
- [x] Partly hidden by a tall item in front, idle on and off, four facings; an item behind does not cover — evidence: tests and the comparison. The item in Issue 1 is on the same row, not behind.
- [ ] Own chair and desk, vertical sofa and side-by-side seats look as before — FAILED: Issue 1 hides a neighbour's person
- [x] VIS-05 bar holds — evidence: attempt 2 measurements; no new per-frame work
- [x] Checks pass; before/after screenshots of `/dev/tet-decor` exist (the PR body is still to be written)

### Rules (CLAUDE.md)
No violations found. No High path, no new out-of-plan file.

### Blockers from review agents
None (no trigger matched).

### Nits (do not block)
- `seated-cover.ts`, comment on `keepOrder`: the lines are unevenly wrapped.

### Follow-ups (out of scope)
- Unchanged (neighbour's desk and PRE-09 wording for Ming; sitter order where nothing is covered; a projector on a chair's tile refused or warned about in the editor, which would also remove Issue 1's layouts).
