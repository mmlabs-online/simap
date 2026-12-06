## Attempt 1 — 2026-12-06
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format. Finished in 162ms on 1648 files"
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1546 files, no violations"
- `pnpm test`: exit 0, "Test Files 608 passed | 1 skipped (609)", "Tests 6176 passed | 7 skipped (6183)" (same as impl-log)
- `pnpm build`: exit 0, "Compiled successfully"
- Regression re-run on `origin/main` product code (`git archive origin/main` into a scratch dir, plus the new test and the pure `desk-top.ts` helper it imports): `vitest run desk-devices.test.ts -t "BUG-016 regression"`: "Tests 62 failed | 10 passed". Failures include `device.monitor.n leaves the tabletop`, `device.monitor.w overlaps device.laptop.w` and `device.phone leaves the tabletop`. This matches impl-log.
- Scripted probe (scratch Vitest file, not in the repo): `buildDrawList` for `desk.single` in s/n/e/w with the six-device set, compared with the desk frame's alpha mask from `public/sprites/office.png`. Results are used in Issues 1 and 2.

### Acceptance criteria
- [x] 1 Regression test (base-strip oracle). Evidence: `desk-devices.test.ts` › "BUG-016 regression…". It fails 62/72 on main (my re-run) and passes on HEAD.
- [x] 2 D62 A3 stacking past the room limit, with `overflow`. Evidence: `desk-devices.test.ts` › "no room left…", plus the rewritten `device-slots.test.ts` overflow case. Both green.
- [x] 3 Kinds in screen-space order. Evidence: `desk-devices.test.ts` › "monitors behind laptop and phone; PC under; …". Green. In practice the "PC under" part is not visible: see Issue 2.
- [x] 4 Default tabletop for undeclared art. Evidence: `desk-devices.test.ts` › "defaultDeskTop…" and `placement.test.ts` › "desk custom image…". Green.
- [x] 5 Glow rects follow the new positions. Evidence: `placement.test.ts` › "screen rects equal the drawn monitor rects after the layout (two monitors, desk w)", and the existing states.on tests are green.
- [ ] 6 Screenshot 1–3 situations look right on `/dev/roommap`. FAILED, see Issues 1 and 2. The page itself would not render, so the evidence is a composite (`roommap-before.png` / `roommap-after.png`). That substitute is acceptable.
- [x] 7 `device-types-state.ts` is unchanged and `SLOTS` keeps its values. Evidence: not in the diff, and the tests are green.
- [x] 8 All checks pass. Evidence: above.

Visual judgement against the ticket's Expected ("every device on a desk is drawn inside the desk's tabletop"; "a PC under the desk, as seen in screen space"):
- n desk: fixed. Monitors sit on the tabletop along the edge away from the occupant, and nothing hangs on the front face.
- e/w desks: better than before (nothing crosses the side edges, nothing piles up in one column off the desk). But the monitors still stick up above the desk's top edge by about 15 px, and that can be avoided (Issue 1).
  - The two tall monitors still overlap each other on screen. That cannot be avoided with this art: the desk is 37 px wide and a monitor frame is 24×48, so two monitors fit neither side by side nor one above the other in a 63 px tabletop.
  - The plan's base-strip assumption accepts that overlap ("Ming judges the look after merge"). It is not a blocker.
- s desk: a regression (Issue 1). This direction was "close to correct" before (ticket, Actual). Now about two thirds of each monitor floats above the desk.
- PCs: a regression in every direction (Issue 2).

### Issues
#### Issue 1 — 🔴 blocker — visual regression: monitors protrude above the desk art (s worst, e/w too)
- **Where**: `src/lib/sprites/device-slots.ts:275-278`. The candidate range bounds the box's x by `geo.desk`, but y only by the strip (`y0 = zone.y`). On top of that, `DEPTH.monitor = 1` (`:140`) pulls the strip to the very back edge of the tabletop.
- **Expected**: devices look seated on the desk, as in Expected bullet 1. The plan's base-strip rule lets a monitor stick up above the *tabletop rect*, so that two monitors can share an e/w desk. It does not allow a device's drawn box to sit mostly outside the desk sprite. The s direction must not get worse than `main`.
- **Actual** (probe, room px relative to the seat tile; desk drawn top is −21 for s and −20 for e/w):
  - s: `device.monitor.s` y −43..−9, so 22 of its 34 px are above the desk's top edge. On `main` it was at y −14..20, entirely inside the desk sprite.
  - e: the monitors are at y −35 and −25 (box tops), 15 px and 5 px above the desk top.
  - w: the monitors are at y −33 and −23, 13 px and 3 px above the desk top.
  - This is visible in `roommap-after.png`: the top-left desk's screens sit on the wall/floor above the desk, and the e/w screens rise above the desks.
- **Fix instruction**:
  - In `placeDevices`, add the y counterpart of the existing x constraint. A candidate is valid only if its drawn box top is at or below `geo.desk.y - ALLOW_UP`. Use a small allowance, e.g. 4 px; name it and document it in `desk-top.ts`.
  - With that constraint, "back edge" for a monitor becomes the back-most position the box allows. A strip that cannot fit anywhere falls back to D62 stacking, which is already implemented.
  - Feasibility check, done with the probe numbers:
    - s: the strip at y −1..9 fits inside the declared top.
    - e/w: strips at 14..24 and 24..34 fit, so both monitors stay inside the desk's vertical span.
  - Add a test to `desk-devices.test.ts`: "no device box rises more than ALLOW_UP above the desk's drawn top". Use desk.single, desk.pair and the custom desk; s/n/e/w; 1–6 devices.
  - If this makes some six-device cases stack (for example the laptop on the s desk), that is acceptable under D62 A3. Relax the pure-layout "no stacking" assertion only for the named cases that cannot fit, and list them in impl-log.
  - Regenerate `roommap-after.png`.

#### Issue 2 — 🔴 blocker — PCs are fully hidden behind the desk in all four directions
- **Where**:
  - `src/lib/sprites/desk-top.ts:42-47` (`underRect`): the band from the tabletop bottom to the desk's drawn bottom.
  - `src/lib/sprites/device-slots.ts:261-263`: PC placement.
  - Together with D62 A4: the PC is painted *before* the desk.
- **Expected**: Expected bullet 3, "a PC under the desk, as seen in screen space", and D62 A4, "painted before its desk, offset toward the occupant". The PC must remain visible. On `main` it showed beside or under the desk; see `roommap-before.png`, green/blue LED boxes at the A1, e and w desks.
- **Actual** (probe vs the desk frame alpha mask):
  - s: `device.pc` x 48..60, y 12..32 lies entirely inside the opaque right leg/drawer block (opaque desk pixels at x 39..62 for rows 17..29, and the whole width down to row 16).
  - n: x 4..16, y 14..34 lies inside the opaque left block.
  - e: x 20..32, y 44..64 and w: x 0..12, y 43..63. The e/w desk sprites are opaque across their whole width down to the bottom row.
  - So every PC is painted and then completely covered. `roommap-after.png` shows no PC on any desk.
  - The tests pass only because they check that the strip is inside the drawn rect, not that the PC can be seen.
- **Fix instruction**:
  - Put the PC zone where the desk art does not cover it, offset toward the occupant per D62 A4. Two acceptable ways:
    - (a) Declare an `under` rect per `desk.*` key in `keys.json`, next to `top`. Measure it over the transparent leg gap (s, n) or as a band that extends below/beside the desk's occupant-side edge (e, w; there is no gap). For undeclared art, the default extends the band below the drawn bottom by the PC height.
    - (b) Compute the zone so the PC box extends past the desk's drawn edge on the occupant side, the way `main` did.
  - Add a test that fails on the current HEAD:
    - At least half of the PC box's area must lie outside the desk's opaque area, for desk.single and desk.pair in s/n/e/w.
    - The opaque area comes from the declared tabletop/front band, or from a small hand-measured opaque-rect table in the test, recorded in impl-log.
    - Or, if you prefer, assert against the new declared `under` rect lying in the transparent region (checked once in `registry.test.ts` against the atlas alpha, if decoding is feasible). If not, record a one-off scripted alpha check in impl-log.
  - Regenerate `roommap-after.png` and confirm that the PCs are visible.

### Rules (CLAUDE.md)
No violations found.
- R1: all new code is in `src/lib/sprites`, and check:layers is clean.
- R2, R3, R6, R7: not touched.
- R4: every changed product/test file is in the plan's file list.
- R5: new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 Two monitors overlap each other on e/w single desks. The art makes this unavoidable (see above). Keep it in "Ming verification after merge" in the PR.
- 💭 `device-slots.ts`: the candidate search is O(zone area × placed) per device. That is fine at these sizes (≤ 8 devices, ≈ 62×64 zone), but worth a comment if zones grow.
- 💭 The branch also carries orchestrator bookkeeping (the `work/backlog.md` board edits and `work/tickets/BUG-017/ticket.md`). Per CLAUDE.md the board changes only on `main`. This comes from the session's mandated branch, not from the implementer.

### Follow-ups (out of scope)
- `/dev/roommap` throws "useApiFetch needs an ApiFetchProvider" at HEAD (impl-log). It needs its own bug ticket; it blocks real browser screenshots.
- A "+N" overflow marker needs a new D-row amending D62 A3. `deviceOverflow` is ready for it.
- Ming to check screenshot 4 (real catalog desk with drawers) and the `hostRow` clipping suspicion in a real room.

## Attempt 2 — 2026-12-06
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format. Finished in 157ms on 1648 files"
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1546 files, no violations"
- `pnpm test`: exit 0, "Test Files 608 passed | 1 skipped (609)", "Tests 6178 passed | 7 skipped (6185)" (same as impl-log)
- `pnpm build`: exit 0, "Compiled successfully"
- Regression evidence: unchanged from Attempt 1 (62/72 fail on `origin/main` code, all pass on HEAD).
- Commit `d0cad42e` ("review attempt 2") holds only orchestrator bookkeeping (`work/backlog.md`, `ticket.md`).

### Attempt-1 blockers
- Issue 1 (monitors above the desk art): **fixed**.
  - `device-slots.ts` adds the `y0 = geo.desk.y - ALLOW_UP + s.y` bound, and `desk-top.ts` defines and documents `ALLOW_UP = 4`.
  - New test `desk-devices.test.ts:344` "no device box rises more than ALLOW_UP above the desk's drawn top" is green.
  - In `roommap-after.png` the s monitors sit on the tabletop, and the e/w monitor tops are about 4 px above the desk top edge.
  - Stacking is now named exactly in the test: the laptop on the desk.single s and custom s desks. That is acceptable under D62 A3 and listed in impl-log.
- Issue 2 (PCs hidden under the desk): **fixed as asked, but the fix creates a new defect** (Issue 3 below).
  - Every PC is now visible, and `desk-devices.test.ts:359` "at least half of its box lies outside the drawn desk" is green.
  - Fix (b) from my Attempt-1 instruction ("past the desk's drawn edge on the occupant side") did not account for the chair. On the occupant side, that is where the chair stands. That gap was in my instruction; the implementer followed it.

### Acceptance criteria
- [x] 1 Regression test. Evidence: `desk-devices.test.ts` › "BUG-016 regression…" (fails on main, passes on HEAD).
- [x] 2 D62 A3 stacking past the room limit, with `deviceOverflow`. Evidence: "every case fits…" with the exact stacked set, and "no room left…". Green.
- [ ] 3 Kinds in screen-space order, "a PC under the desk". FAILED for n and e, see Issue 3.
- [x] 4 Default tabletop for undeclared art. Evidence: `defaultDeskTop` tests and `placement.test.ts` › "desk custom image…". Green.
- [x] 5 Glow rects follow the monitors. Evidence: `placement.test.ts` › "screen rects equal the drawn monitor rects…". Green.
- [ ] 6 Screenshot situations look right (composite `roommap-after.png`). FAILED, see Issue 3. The monitors and other devices now look right in all four directions.
- [x] 7 `device-types-state.ts` and `SLOTS` values unchanged. Evidence: not in the diff.
- [x] 8 All checks green. Evidence: above.

### Issues
#### Issue 3 — 🔴 blocker — the PC is drawn on top of the chair (and the person sitting there) for n and e desks
- **Where**:
  - `src/lib/sprites/desk-top.ts` `underRect`: the zone is a 14 px band on the occupant side. For n it is above the desk; for e it is right of the desk.
  - `src/lib/sprites/device-slots.ts` PC branch, the "Next to the desk's drawn edge on the occupant's side" block and its candidate search.
  - `placeDevices` knows nothing about the chair.
- **Expected**:
  - Ticket Expected bullet 3: "a PC under the desk, as seen in screen space".
  - D62 A4: painted before its desk, offset toward the occupant.
  - A PC box must never cover the seat's chair or the occupant's avatar. A box sitting on the chair seat reads as wrong, and in a real room it hides the person.
- **Actual** (`roommap-after.png`, composite at 3x; room px read from the image, about ±2 px):
  - n desk (bottom-left): the PC box (about x 35..47, y 122..140) lies inside the chair's drawn box (about x 32..63, y 100..140).
  - e desk (middle-right): the PC box (about x 226..237, y 107..124) lies inside the chair box (about x 225..257, y 103..155), next to the avatar's head.
  - s and w are fine because they happen to land clear of the chair:
    - s: the PC stands under the right-hand drawers, and the chair is on the left tile.
    - w: the PC stands below the chair, at the desk's lower-left.
  - The tests do not catch this because none of them knows the chair position.
- **Fix instruction** (keep everything else as it is; this is the only change asked):
  1. Add `avoid: Box[]` to `DeskGeometry` (`device-slots.ts`). In `placement.ts`, at the `geo` construction, fill it with the seat's spot tile (`parts.spot.x * TILE, parts.spot.y * TILE, 32, 32`), which covers the sitting or standing person. When `parts.chair` is set, also add the chair's drawn box: its manifest frame rect `chair.x * TILE + anchor[0]`, `chair.y * TILE + anchor[1]`, `w`, `h`, or its tile rect for custom chair art.
     - Chair-only seats draw no devices, so nothing changes for them.
  2. In the PC candidate search, reject any candidate whose full drawn PC box overlaps any `avoid` box (not just its base strip; use `box` offset by the strip position, as for the desk-width bound). Other kinds are unchanged.
  3. Fallback order for the PC, when no candidate in `underRect(drawn, dir)` is free:
     - First, search a second zone: the screen-space band just below the desk's drawn bottom (`{ x: drawn.x + inset, y: drawn.y + drawn.h, w, h: PC_REACH }`, the same shape `underRect` returns for s), with the same `avoid` rule.
     - Only then use D62 A3 stacking.
     - Expected result with the current art:
       - n: the PC moves to the free tile beside the chair, above the desk, on the floor behind it.
       - e: the PC moves to the right of the desk's lower tile, as w does now.
       - s and w: unchanged.
     - Either landing spot is fine as long as the box stays clear of the chair and the spot.
  4. Test (in `desk-devices.test.ts` or `placement.test.ts`, via `buildDrawList` with the standard seat shape):
     - For `desk.single` and `desk.pair` in s, n, e and w, with the six-device set, the PC box overlaps neither the chair's drawn box nor the spot tile.
     - The existing "at least half outside the drawn desk" test stays green.
     - This test must fail on the current HEAD for n and e. Note that in impl-log.
     - A pure `placeDevices` test with a hand-made `avoid` box that covers the whole occupant-side band, showing that the PC falls back to the band below the desk.
  5. Regenerate `roommap-after.png` and check that no PC overlaps a chair or avatar. Record it in impl-log.
- Do not change the monitor, laptop, phone or other layout, `ALLOW_UP`, `FRONT_BAND`, `keys.json` or the stacking rules. No new files besides tests.

### Rules (CLAUDE.md)
No violations found.
- R1: the new code is in `src/lib/sprites`, and check:layers is clean.
- R4: every changed file is in the plan.
- R5: the new logic has tests.
- R2, R3, R6, R7: not touched.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 On `desk.single.s` with six devices, the phone and printer stand behind the monitors (their boxes overlap, their strips do not). This is a documented limit of the ALLOW_UP bound and is exempted in the ordering test. Keep it in "Ming verification after merge".
- 💭 Two monitors on e/w single desks still overlap each other on screen. The art makes this unavoidable (Attempt 1). Ming verification after merge.
- 💭 Carried over from Attempt 1: the candidate search is O(zone area × placed), which is fine at these sizes.

### Follow-ups (out of scope)
- `/dev/roommap` needs an `ApiFetchProvider` (it renders 500 at HEAD). File a separate bug.
- A "+N" overflow marker needs a D-row amending D62 A3.
- Ming to check screenshot 4 (real catalog desk with drawers) and the `hostRow` clipping suspicion in a real room.
- In face-to-face desk clusters, a PC in the band below an n desk can be covered by the next desk row. Ming should judge this in a real room.

## Attempt 3 — 2026-12-06
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "Finished in 143ms on 1648 files"
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1546 files, no violations"
- `pnpm test`: exit 0, "Test Files 608 passed | 1 skipped (609)", "Tests 6187 passed | 7 skipped (6194)" (same as impl-log)
- `pnpm build`: exit 0, "Compiled successfully"
- Negative check for the new test: in a scratch worktree at `ac739b9b`, `device-slots.ts` and `placement.ts` were restored to `ac739b9b~1` (Attempt 2 code), then `vitest run desk-devices.test.ts -t "attempt 3"` was run. Result: "Tests 4 failed | 4 passed". The failures are desk.single n/e and desk.pair n/e, which matches impl-log. The worktree was removed afterwards.
- Regression evidence for the original bug: unchanged from Attempt 1 (62/72 fail on `origin/main` code, all pass on HEAD).
- Commit `3d39cd01` ("review attempt 3") holds only orchestrator bookkeeping (`work/backlog.md`, `ticket.md`).

### Attempt-2 blocker
Issue 3 (the PC drawn on the chair for n and e desks) is **fixed as instructed**. Each step of the instruction maps to the code as follows:
1. `avoid: Box[]` is on `DeskGeometry` (`device-slots.ts:123-124`).
   - `placement.ts:453-478` fills it with the spot tile (`parts.spot` × TILE, 32×32).
   - It also adds the chair's drawn box: `chairArt.drawn` for custom row art, or the manifest frame rect at the chair tile plus the anchor. This uses the same `+ anchor` convention as `addItem` (`placement.ts:226`).
2. The PC candidate search tests the full drawn box (`x - s.x, y - s.y, box.w, box.h`) against `avoid` (`device-slots.ts:301-318`). Other kinds pass `[]`, so their layout is unchanged.
3. The fallback order is: `underRect` first, then the band below the desk's drawn bottom (desk width less a 2 px inset, `PC_REACH` high, same `avoid` rule), then D62 A3 stacking (`device-slots.ts:319-330`).
4. Tests:
   - `desk-devices.test.ts` › "BUG-016 attempt 3: a PC never covers the chair or the person" covers desk.single and desk.pair in s/n/e/w, through `buildDrawList`. It fails on Attempt 2 code for n/e (my run) and is green now.
   - The pure test "a PC falls back to the band below the desk when its occupant-side band is taken" covers n/e/w × 3 desks. It checks that the PC is not stacked, stays clear of the blocked band, and has its strip below the desk.
   - The "at least half outside the drawn desk" test is still green.
5. `roommap-after.png` was regenerated, and I viewed it:
   - n (bottom-left): the PC now stands above the desk, right of the chair, on the floor behind the desk.
   - e (middle-right): the PC stands right of the desk's lower part, below the chair.
   - w: unchanged, PC below the chair at the desk's lower-left.
   - s: unchanged, PC under the right-hand drawers.
   - No PC overlaps a chair or an avatar.
   - Monitors, laptops and phones look the same as in Attempt 2.

No other regressions:
- The diff of `ac739b9b` touches only `device-slots.ts`, `placement.ts`, the listed tests, impl-log and the image.
- `ALLOW_UP`, `FRONT_BAND`, `keys.json`, the stacking rules and the layout of the other kinds are untouched.
- The full suite is green.

### Acceptance criteria
- [x] 1 Regression test. Evidence: `desk-devices.test.ts` › "BUG-016 regression…" (fails on main, passes on HEAD; Attempt 1 re-run).
- [x] 2 D62 A3 stacking past the room limit, with `deviceOverflow`. Evidence: "every case fits…" (exact stacked set) and "no room left…". Green.
- [x] 3 Kinds in screen-space order, "a PC under the desk". Evidence: the ordering test, "at least half of its box lies outside the drawn desk", and the new "a PC never covers the chair or the person". All green, and the composite confirms it for s/n/e/w.
- [x] 4 Default tabletop for undeclared art. Evidence: `defaultDeskTop` tests and `placement.test.ts` › "desk custom image…". Green.
- [x] 5 Glow rects follow the monitors. Evidence: `placement.test.ts` › "screen rects equal the drawn monitor rects…". Green.
- [x] 6 Screenshot situations look right. Evidence: the composite `roommap-after.png`, viewed this attempt (see above). `/dev/roommap` does not render (see the follow-up), so the composite is the accepted substitute.
- [x] 7 `device-types-state.ts` and `SLOTS` values are unchanged. Evidence: not in the diff.
- [x] 8 All checks green. Evidence: above.

Ming verification after merge (not reviewer-verified; for the PR body):
- Screenshot 4: a real org desk with drawers (catalog custom art). Devices should sit on the tabletop, not on the drawer front.
- A general look at real rooms with many devices per seat:
  - Does the D62 stacking past the room limit look acceptable, or is the "+N" follow-up wanted?
  - Check the `hostRow` clipping suspicion.
- On `desk.single.s` with six devices, the phone and printer stand behind the monitors (their boxes overlap, their strips do not). This is a documented limit of the ALLOW_UP bound.
- Two monitors on e/w single desks overlap each other on screen. The art makes this unavoidable.
- In face-to-face desk clusters, a PC in the band behind an n desk, or in the fallback band below a desk, can be covered by the next desk row. Judge this in a real room.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: the new code is in `src/lib/sprites`, and check:layers is clean.
- R4: every changed product/test file is in the plan.
- R5: the new logic has tests, including a negative check.
- R2, R3, R6, R7: not touched.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 impl-log Attempt 3 says "avatars are an overlay and not in the composite", but `roommap-after.png` does show avatar figures on the chairs. This is wording only and does not affect the result.
- 💭 The attempt-3 test approximates the spot tile from the chair op box (centre column, bottom row), not from `parts.spot`. It matches the standard seat shape, but would drift if a chair frame's anchor changed.
- 💭 Carried over: the candidate search is O(zone area × placed). With the second zone it can run twice for a PC, which is still fine at these sizes.
- 💭 Carried over: the branch also carries orchestrator bookkeeping (`work/backlog.md` board edits, `work/tickets/BUG-017/ticket.md`). This comes from the session's mandated branch, not from the implementer.

### Follow-ups (out of scope)
- `/dev/roommap` throws "useApiFetch needs an ApiFetchProvider" (renders 500 at HEAD). File a separate bug.
- A "+N" overflow marker needs a D-row amending D62 A3. `deviceOverflow` is ready for it.
