## Attempt 1 — 2026-12-06
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format. Finished in 162ms on 1648 files"
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1546 files, no violations"
- `pnpm test`: exit 0, "Test Files 608 passed | 1 skipped (609)", "Tests 6176 passed | 7 skipped (6183)" (same as impl-log)
- `pnpm build`: exit 0, "Compiled successfully"
- Regression re-run on `origin/main` product code (`git archive origin/main` into a scratch dir, plus the new test and the pure `desk-top.ts` helper it imports): `vitest run desk-devices.test.ts -t "BUG-014 regression"`: "Tests 62 failed | 10 passed". Failures include `device.monitor.n leaves the tabletop`, `device.monitor.w overlaps device.laptop.w` and `device.phone leaves the tabletop`. This matches impl-log.
- Scripted probe (scratch Vitest file, not in the repo): `buildDrawList` for `desk.single` in s/n/e/w with the six-device set, compared with the desk frame's alpha mask from `public/sprites/office.png`. Results are used in Issues 1 and 2.

### Acceptance criteria
- [x] 1 Regression test (base-strip oracle). Evidence: `desk-devices.test.ts` › "BUG-014 regression…". It fails 62/72 on main (my re-run) and passes on HEAD.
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
- 💭 The branch also carries orchestrator bookkeeping (the `work/backlog.md` board edits and `work/tickets/BUG-015/ticket.md`). Per CLAUDE.md the board changes only on `main`. This comes from the session's mandated branch, not from the implementer.

### Follow-ups (out of scope)
- `/dev/roommap` throws "useApiFetch needs an ApiFetchProvider" at HEAD (impl-log). It needs its own bug ticket; it blocks real browser screenshots.
- A "+N" overflow marker needs a new D-row amending D62 A3. `deviceOverflow` is ready for it.
- Ming to check screenshot 4 (real catalog desk with drawers) and the `hostRow` clipping suspicion in a real room.
