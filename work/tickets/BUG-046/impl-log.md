## Attempt 1 — 2026-12-29

### Regression test before the fix
`src/lib/sprites/placement.test.ts` › `BUG-046: a tall item in front of a seated character covers it (idle off and on)`,
written first and run on the unchanged product code (`npx vitest run src/lib/sprites/placement.test.ts -t BUG-046`):

```
FAIL  src/lib/sprites/placement.test.ts > BUG-046 seated characters behind tall items > BUG-046: a tall item in front of a seated character covers it (idle off and on)
AssertionError: expected 6 to be less than 5
 ❯ src/lib/sprites/placement.test.ts:2258:20
    expect(avatar).toBeLessThan(off.ops.findIndex(keyed("decor.tet.mai")));
Tests  1 failed | 136 skipped (137)
```

### DEVIATION from plan step 3 (needs the reviewer's and Ming's eye)
The plan says every op in front covers a sitter except the seat's own, and assumes a neighbour's desk hides "a few
pixels". That premise is false. The default layout (`default-layout.ts`, 3 x 2 pitch, any room with no saved layout)
puts the next desk row directly under the chair row: built as planned, 8 of 12 seated members shrank to a sliver of hair
(`screenshots/rejected-default-layout-plan-step-3.png`).

Implemented instead: **no seat's desk, chair, devices or desk goods cover a seated character** (own or neighbour's).
Fixtures, walls, the Tết scene, custom items and static pets cover by the walkers' depth rule. All ticket criteria still
hold and desk layouts look as before. Consequence: a neighbour seat's desk no longer "partly hides" a seated person
(PRE-09 read literally); it did not before this ticket either, except behind the own desk and by row order for south
sitters, both unchanged. The rule lives in `splitStanding` (`seated-cover.ts`).

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/seated-cover.ts` (new) | Which ops cover a sitter and where they sort, one rule for idle off and on |
| `src/lib/sprites/placement.ts` | Records furniture, wall and static pet ops with their depth line; idle mask; static order |
| `src/lib/sprites/placement.test.ts` | Tests |
| `src/app/dev/tet-scene/TetSceneDemo.tsx` | Comment about BUG-046 became false |
| `work/tickets/BUG-046/screenshots/` | UI PR screenshots |

### Tests added / changed
All in `placement.test.ts` › `BUG-046 seated characters behind tall items`: the regression test above; all four facings
(mai, đào, Christmas tree, tall plant); `scene.tet`; two rows behind; item behind; own things; east-facing tie; vertical
sofa and side by side; order between sitters; resting pet; walls and door; custom image and placeholder; default layout
desk rows do not cover (new, for the deviation); room with nothing in front.

Test setup notes: a 48 px `plant.tall` cannot reach a south sitter over a 1-row desk, so that one case uses a chair-only
seat. The placeholder case uses a 1x2 item starting on the chair tile (a placeholder has no overhang).

The golden snapshot is unchanged.

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0; `pnpm check:layers`: 2888 files, no violations
- format:check: all matched files use the correct format
- test: 12305 passed, 7 skipped
- build: exit 0
- db integration: not run (CI-only, no DB change)

### Performance (VIS-05)
- Masks are built once in `buildDrawList`, not per frame.
- `/dev/roommap-busy` (`next dev`, headless Chromium, three 12 s readings): after p50 16.7 ms, p95 16.7-16.8 ms,
  0.0% over 20 ms; before (old `placement.ts`) p50 16.7 ms, p95 16.7-16.8 ms, 0.0%.
- `buildDrawList` on the busy room (105 seats, median of 60 in Vitest): idle on 4.2 -> 5.3 ms, idle off 3.8 -> 5.7 ms;
  idle mask ops 90 before and after. Measured with the same `seated-cover.ts`; "before" is `placement.ts` at HEAD.

### Screenshots (deviceScaleFactor 2)
`before-` / `after-dev-tet-decor.png`, `before-` / `after-dev-tet-scene.png`, `after-default-layout-tall-items.png`
(default layout with a mai and a Christmas tree; idle off above, on below), `rejected-default-layout-plan-step-3.png`.
Looked at: tall items cover the people behind them; own chairs, desks and desk goods look unchanged; side-by-side and
front/back desk rows (temporary dev page, removed) show no cut-offs. In the walled Tết scene demo the seated member
behind the scene is now completely hidden.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Should a neighbour's desk partly hide a seated person? It needs art-aware masking or wider default row spacing.
- Walkers are still hidden by the next desk row in the default layout (existing behaviour, not changed).
- The ticket cites `docs/spec-v1.md:2277`; the *Drawing* paragraph is now at `:2327`.

### Scope self-check
- Could the diff be smaller? No: one new helper file, small edits in `placement.ts`, tests.
- Diff size: see `git show --stat` of the `BUG-046` commit.

## Attempt 2 — 2026-12-29

Fixes review attempt 1: Issue 1 and the two nits. The deviation from plan step 3 is unchanged.

### Regression test before the fix
`placement.test.ts` › `a covering item that moves does not jump over the furniture in front of it` (the reviewer's
repro), run on the unchanged attempt 1 product code:

```
AssertionError: expected 17 to be less than 10
Tests  1 failed | 153 skipped (154)
```

### Fix
`keepOrder` (`seated-cover.ts`), run only when a sitter moved something: over the furniture, walls and behind-desk
characters in their old order, anything now under an overlapping thing that is behind it (higher up) is moved to just
after that thing. It differs from the reviewer's prototype in that it runs once on the sorted list, so it also covers
chains, lifted walls, resting pets and a south-facing sitter who has to follow their moved chair.

Things on one depth line are a tie and may still swap. Keeping their order too put an east-facing sitter's own desk
over them (existing test `an east-facing sitter is over its desk and under a tall item below its chair` failed).

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/seated-cover.ts` | `keepOrder`; header comment (nit) |
| `src/lib/sprites/placement.ts` | Depth line of behind-desk characters; calls `keepOrder` |
| `src/lib/sprites/idle.ts` | `idlePainters` comment (nit) |
| `src/lib/sprites/placement.test.ts` | Tests |

### Tests added
- The repro above.
- `generated rooms: no sitter puts a thing over an overlapping one in front of it (idle off)`: 300 seeded rooms (desks
  in all rotations, plants, mai, đào, Christmas tree, `scene.tet`, sofas), idle off. It fails with `keepOrder` disabled
  (8 swaps).

### One-off run (temporary test, removed): 5000 seeded rooms, idle off, bounding boxes
| Count | `origin/main` | attempt 1 | attempt 2 |
|---|---|---|---|
| Overlapping furniture on different rows that swapped | 0 | 119 | 0 |
| Item in front drawn under a sitter | 3550 | 0 | 0 |
| Item behind drawn over a sitter | 0 | 0 | 0 |
| Item on the chair row drawn over a sitter | 0 | 19 | 4 |
| Overlapping furniture on one row that swapped | 0 | 518 | 557 |
| Own desk or chair drawn over a non-south sitter | 107 | 107 | 120 |
| Sitters on different rows in the wrong order | 646 | 398 | 396 |

The 13 added own-desk cases are all a sideways sitter's desk over 64 px² of them: the desk stands a row in front of an
item that was moved over the sitter, so it moves with it (the reviewer accepted up to 84 px² of this). None of the
attempt 2 wrong sitter orders is new against `main`.

### Screenshots
Not retaken: `keepOrder` moves nothing on `/dev/tet-decor`, `/dev/tet-scene` (temporary console log) or in the default
layout with a mai or Christmas tree on any tile.

### Checks (actual output summary)
- format:check: all matched files use the correct format
- typecheck: exit 0; check:layers: 2888 files, no violations
- test: 12307 passed, 7 skipped
- build: exit 0
- db integration: not run (CI-only, no DB change)

### Out-of-plan files
`src/lib/sprites/idle.ts` (comment only, review nit).

### Follow-ups
No new ones.

### Scope self-check
Only Issue 1, its tests and the two nits.

## Attempt 3 — 2026-12-29

Fixes review attempt 2, Issue 1, with both of the reviewer's code changes. The deviation from plan step 3 is unchanged.

### Regression tests before the fix
Run on the attempt 2 product code (`seated-cover.ts` at HEAD), `npx vitest run src/lib/sprites/placement`:

```
layout A  AssertionError: b: expected 23 to be less than 11   (b's desk after its monitor)
layout B  AssertionError: a: expected 26 to be greater than 33   (a's chair over a)
layout C  AssertionError: b: expected 23 to be less than 22
generated rooms   room 528: desk.single.w over device.monitor.w
Tests  4 failed | 170 passed (174)
```
With both changes: 174 passed. With the tie rule alone (`GRAZE = 0`), B and C still fail.

### Fix
`seated-cover.ts` only. `placeSitters` ignores a box overlap under 4 px (`GRAZE`) for covering things and for the seat
things a sitter overlaps; the idle-on call is unchanged. `keepOrder` also keeps the order of two things of one seat on
one depth line. No early exit added.

### Tests
- `layout A/B/C: desks stay under their devices and chairs under their sitters`. "Desk under its devices" is asserted on
  the monitor: the PC is drawn before its desk on `main` too. The rooms are 12x10 so that all three can be saved.
- The generated-rooms test now keeps only rooms that pass `checkLayoutRules` (300 of them) and also fails when two
  overlapping things of one seat swap.

### Painted-pixel comparison against `origin/main` (f13f6bb4, idle off; temporary harness and worktree removed)
Topmost furniture, wall or avatar pixel from the atlas alpha; every room passes `checkLayoutRules`; all seats occupied,
`desk.single`, Monitor plus random PC, Laptop and second Monitor.
- Run 1: 5000 rooms 9x10, 20444 occupied seats (rotations 0/90/180/270: 5061/5074/5123/5186).
- Run 2: 8000 rooms 7x9, all library fixtures, 36560 occupied seats (9152/9174/9169/9065).

| Rooms (run 1 / run 2) | Attempt 2 | Attempt 3 |
|---|---|---|
| Desk hides its own devices | 2 / 18 | **0 / 0** |
| Neighbour's desk cuts a sitter | 0 / 4 | **0 / 0** |
| Chair hides its own sitter | 0 / 0 | **0 / 0** |
| Own desk or neighbour's chair over a sitter | 0 / 0 | 0 / 0 |
| Item behind, or on the chair row, over a sitter | 0 / 0 | 0 / 0 |
| Item in front over a sitter (the fix) | 416 / 917 | 416 / 895 |

Other differences left in attempt 3, all also present in attempt 2:
- `screen.projector` hides a neighbour seat's chair on its own row (up to 572 px): 3 rooms of run 2 (7 in attempt 2).
  Visible: that neighbour sits in front of the screen with no chair. The screen is covering a sitter further back and,
  being on one line with the chair (a tie), jumps over it. Tried keeping the chair over it in `keepOrder`: the chair came
  back, but in 2 rooms it then cut the covered sitter down to hair (181 px), so the change was reverted. Painter order
  cannot do both.
- `window.double` in front of a seat is drawn over its chair, desk or monitor (up to 240 px; run 2: chair 19 rooms, desk 1, monitor 1): walls are lifted
  to cover sitters (plan step 6).
- Same-row items against a desk edge: 36 px at most. Neighbour's monitor over a sitter: 12 px (2 rooms). Sitters
  overlapping each other: 57 px at most.

### Screenshots
Not retaken: the draw lists of both `/dev/tet-decor` rooms, both `/dev/tet-scene` rooms and the default layout with a mai
or Christmas tree on every tile (196 lists) are identical to attempt 2.

### Checks (actual output summary)
- format:check: all matched files use the correct format
- typecheck: exit 0; check:layers: 2888 files, no violations
- test: 12310 passed, 7 skipped
- build: exit 0
- db integration: not run (CI-only, no DB change)

### Out-of-plan files
None new.

### Follow-ups
- The projector-over-chair case above needs art-aware masking; decide with the neighbour-desk follow-up.

### Scope self-check
Only Issue 1 and its tests.

## Attempt 4 — 2026-12-29
Allowed by Ming beyond the loop limit. Fixes review attempt 3, Issue 1, plus one more case of the same kind.

### Files touched
- `src/lib/sprites/placement.ts`: `behindDesk.push` passes `item`. Required because of Issue 1.
- `src/lib/sprites/seated-cover.ts`: `keepOrder` keeps a prop (sub-tile fixture, `isProp`) above what it ties with and
  overlaps; comments. Required because of the second case below.
- `src/lib/sprites/placement.test.ts`: three tests and the layer-order check in the generated-rooms test.

### Tests, each failing before its fix
- `a thing moved over a character behind its desk keeps the order of its layers`:
  `expected [ 20, 19, 18, 17, 16 ] to deeply equal [ 16, 17, 18, 19, 20 ]`. The reviewer's room reproduces only with
  devices on the seats (Monitor and PC), so the test passes them.
- `a prop stays on top of an item that moves over a sitter`: `expected 6 to be greater than 13`.
- `a prop stays on top of a desk device when both are re-sorted`: `expected 11 to be greater than 12` (with the host
  rule alone).
- The generated-rooms test now also fails when the avatar ops of one seat change their relative order. Its 300 rooms do
  not hit Issue 1: it passed without the fix, and only the first repro test failed.

### Check of the other entries of the ordered list
`seated-cover.ts` builds none. `placement.ts` has three sources:
- Characters behind their desks: Issue 1, fixed.
- Static pets (`emitPets`), pushed with no `item`: left as is. In 60000 generated rooms (289459 shadow and pet pairs)
  no shadow was painted over its pet.
- Items: a prop has an item but no group with its host, the same kind of gap. One seat, a `cabinet.filing` and a
  `prop.mug` on it: the cabinet was painted over the mug (`main` is right; 1014 of 60000 generated rooms with up to
  3 props had a host over a prop). Fixed.

### Generated-room comparison (draw lists, idle off, temporary probes removed)
30000 rooms with up to 3 props and 30000 without, seats with Monitor and PC, `checkLayoutRules` passing:
- The one-line fix changes 62 and 60 lists against attempt 3; no character has its layers out of order.
- The prop rule changes 600 lists with props and 0 without.
- A prop painted under something it was drawn after: 5 rooms, all one prop over another, the same as attempt 3.
- The painted-pixel comparison was not repeated.

### Screenshots
Not retaken: both `/dev/tet-decor` draw lists are identical to attempt 3. `/dev/tet-scene` was not compared.

### Checks (actual output summary)
- format:check: all matched files use the correct format
- typecheck: exit 0; check:layers: 2900 files, no violations
- test: 12411 passed, 7 skipped
- build: exit 0
- db integration: not run (CI-only, no DB change)

### Out-of-plan files
None new.

### Follow-ups
- Unchanged from attempts 1-3 (neighbour's desk and PRE-09 wording; projector on a chair's tile).

### Scope self-check
Issue 1, the check of the other entries and the one case it found. No board, ticket state or other file changed.
