# Review — SIM-110

## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0, "Types generated successfully", tsc clean.
- `pnpm check:layers` — exit 0, "check-layers: 1337 files, no violations".
- `pnpm test` — exit 0, "Test Files 520 passed | 1 skipped (521)", "Tests 5175 passed | 7 skipped (5182)". The 13 new
  tests were run by name with `--reporter=verbose`: all 13 pass, none skipped.
- `pnpm build` — exit 0.
- These results match impl-log.md.

### Acceptance criteria
- [x] Desk-only: walk ends on the standing spot; present = standing with typing idle and monitor on; away = no
  character, grey tag and an "away" icon or text. Evidence: `walk.test.ts:481` (`desk-only and chair-only seats`: fade
  at `g.spots[seat]` with `facingView(spot.dir)`, out/move start and end on the spots) plus the existing
  `walk-in to a desk-only seat`; `placement.test.ts:808` (desk-only present: 1 idle entry and 1 screen op; away: no
  avatar, no screen, no idle); `SeatOverlay.test.tsx:343` (away tag has `data-away-cue` "Away", the ring and `bg-tile`;
  at zoom 0.1 the dot has `data-marker="away"` on exactly one seat; the present tag has no cue). Code:
  `placement.ts:450`, `SeatOverlay.tsx:50-56,83-87,217-225,313`.
- [x] Chair-only: present = seated on the chair, no typing idle, no glow; away = empty chair and grey tag. Evidence:
  `placement.test.ts` › chair-only present with a Monitor device (avatar ops equal the Standard ones, `idle` `[]`, no
  screen op; away keeps the `chair.office.*` frame and draws no avatar); `SeatOverlay.test.tsx` › chair-only away tag is
  grey with the ring and no away cue.
- [x] The open tag is on the desk, or on the chair for chair-only seats. Evidence: `SeatOverlay.test.tsx` › open tag is
  centred on the desk (desk-only) and on the 1x1 chair tile (chair-only). The open tag centre is within 1 px of the
  seat button centre, and the seat box is the chair tile for chair-only (`placement.ts` seat box, SIM-109).
- [x] Reduced motion and the no-door fade work on every mode. Evidence: `walk.test.ts` › no door: a fade at the
  spot... (both modes, in and out); › reduced motion starts nothing (in/out/move, both modes, `toEqual(NO_WALKS)`).
- [x] Standard seats behave exactly as before. Evidence: `standing` is added only when `shape.mode === "desk"`
  (`placement.ts:450`). `placement.test.ts` › standing: set only on desk-only seats checks `"standing" in ...` is false
  for chair-only, explicit Standard and no shapes. `awayCueOf` needs `standing === true`, so Standard tag text and width
  do not change (`SeatOverlay.tsx:225`). `SeatOverlay.test.tsx` › Standard away tag checks there is no cue and the width
  is `tagWidth("Lee")`, not `tagWidth("Lee Away")`. The existing `explicit Standard shapes give the same draw list as no
  shapes` (`placement.test.ts:700`) still passes. I checked the diff of the existing tests: it only adds lines, and no
  existing `expect` changed (RoomMap.test.tsx changes only its imports and adds mocks; `useAtlas` returns null until the
  new test turns it on). I skipped the manual Standard-room check because there is no DB. It is listed for Ming below.

Accessibility of the away cue: the cue is a word ("Away") in the full tag, or a crescent shape in the dot. It does not
rely on colour alone. Both are inside the tag `<span aria-hidden="true">` (`SeatOverlay.tsx:58-60,74-76`), so screen
readers do not hear the cue. The seat button's `aria-label` already ends ", away" (`copy/roomlayout.ts` `seatLabel`,
`SeatOverlay.tsx:243,258`) and is unchanged, so "away" is not announced twice. The cue uses `currentColor` on the
existing tokens and adds no new colour. The text comes from `roomlayoutCopy.presence.away` (D36).

Ming verification after merge (from plan.md):
- In the check-in view, look at a real room with desk-only and chair-only seats at zoom 0.5 and 2. Check that the
  desk-only "Away" tag reads well, and that the chair-only open tag ("Move here", centred on the chair tile, z-30) is
  acceptable even though it covers the chair and the avatar.
- A Standard room looks exactly as before.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: the ui layer reads a field of a `lib` type and imports no server code; check:layers is clean.
- R4: the changed product and test files are exactly the plan's file list.
- R5: every new branch has a test (the flag, the tag text, the tag and dot `NameTag` branches).
- R2, R3, R6, R7: not touched.

### Blockers from review agents
None.

### Nits (do not block)
- `walk.test.ts` › out starts on the spot and move goes spot to spot: it does not assert `kind: "walk"`. A fade with
  path `[spot]` would also pass the `out` half. Adding `toMatchObject({ kind: "walk" })` would pin it.
- `SeatOverlay.test.tsx` › open tag ... 1x1 chair tile: the test checks that the open tag is centred on the seat
  button, but not that the chair-only button is one tile wide. The name claims a little more than the test checks.
- `SeatOverlay.test.tsx` › desk-only dot test: the comment says the Standard crowd seats "keep theirs" (the ring). The
  test does not assert any ring count for them; it only checks that there is exactly one away glyph.
- `RoomMap.test.tsx`: `loaded.on = true` is never reset. This is harmless now because it is the last test in the file,
  but an `afterEach` reset would be safer.
- `SeatOverlay.test.tsx` `one()`: the presence map sets `s` twice. The spread already covers it.

### Follow-ups (out of scope)
- Block desk-only standing spots for other walkers in `walkGrid` (from the plan).
- Add a jsdom setup for click and memo-dependency tests (from the plan).
