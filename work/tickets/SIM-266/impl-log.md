## Attempt 1 — 2026-12-23

Scope: the approved plan with its defaults (questions 1 to 4). Not committed, as instructed. BUG-046 is not touched.

### SIM-264, SIM-265 and SIM-265.1 as merged, compared with the plan
| Plan (Assumptions 1 to 3) | Merged | Effect |
|---|---|---|
| `useRoomBattle` returns `{ snapshot: { state, clock } \| null }` | returned `{ state, refresh }`; the clock was dropped | `useRoomBattle` now also returns `snapshot` (see Out-of-plan files) |
| `MAP_RESULT_MS` equals `RESULT_LINGER_MS` | `RESULT_LINGER_MS` is exported by `lib/pet-battle/view.ts` | imported |
| `phaseAt`, `roundResult`, `Hearts`, `MoveIcon`, `presenceView.arena`, `lift`, `arenaRect`, `ARENA_HEADROOM` | as the plan says | `Hearts` and `MoveIcon` reused; `roundResult` not needed (the board reads `moves` and `damage`) |
| Spectator and room-state fixtures | only `spectatorOpenFixture`, `roomStateFixture` | added `spectatorBattle()` |

### Files touched
| File | Required because |
|---|---|
| `src/lib/pet-battle/arena-scene.ts` (new) | AC 1 to 5 |
| `src/lib/sprites/arena-painters.ts`, `arena-board.ts` (new) | AC 1, 2, 3, 6 |
| `src/lib/sprites/depth.ts`, `placement.ts` | AC 2 (`hiddenPets`, arena painters) |
| `src/ui/roomlayout/useArenaScene.ts`, `ArenaBoard.tsx` (new) | AC 1 to 4, 6 |
| `src/ui/roomlayout/RoomMap.tsx`, `WalkLayer.tsx`, `SeatOverlay.tsx` | wiring, AC 2, 5 |
| `src/ui/checkin/CheckinPage.tsx` | passes the one room read to the map |
| `src/ui/pet-battle/useRoomBattle.ts` | keeps the read's server clock (out of plan) |
| `src/ui/copy/pet-battle.ts` | D36 |
| `src/ui/pet-battle/battle-fixtures.ts` | `spectatorBattle()` |
| `src/app/dev/pet-battle/{page.tsx,PetBattleDemo.tsx,MapDemo.tsx}` | map states, screenshots |
| `src/app/dev/roommap-busy/{page.tsx,BusyRoomDemo.tsx,busy-fixture.ts}` | `?battle=1` for the measurement |
| `work/tickets/SIM-266/screenshots/*` | UI PR rule |

### Tests added / changed
- New: `arena-scene.test.ts`, `arena-painters.test.ts`, `arena-board.test.ts`, `ArenaBoard.test.tsx`,
  `useArenaScene.test.ts`
- Extended: `depth.test.ts`, `placement.test.ts`, `pet-hit.test.ts`, `RoomMap.test.tsx`, `SeatOverlay.test.tsx`
- Not test-first: this is a feature ticket; the tests were written after the code and the browser checks.

### Checks (actual output summary)
- format:check: exit 0
- typecheck: exit 0
- check:layers: 2721 files, no violations
- test: 1067 files passed, 1 skipped; 11582 tests passed, 7 skipped
- build: exit 0; check:dev-bundle: no dev-token strings
- test:db: not run (no server code changed)

### Browser checks (Chromium, `next dev`)
A temporary page (removed afterwards) ran the real `RoomMap`, `useRoomBattle` and `createBattleApi` over `fetch`;
Playwright answered `/api/pet-battles` with made-up reads. The pets actually drawn on both canvases were counted from the
`drawImage` calls: after each step every pet was drawn exactly once, the fighters' on the arena or beside the owner as
expected.
- Runs: fighter's read (stake 737), spectator, reduced motion, wrong wall clock (+1 and -1 day), 32 x 48 pets,
  Butterfly (moving and reduced), own walking fighter plus a fighter standing away from the seat (both motions), overlay
  `getContext` null (moving and reduced).
- Steps: older answer after a newer one, a slow answer, a lost signal (deadline read), match gone from the answer, arena
  removed and back, room change and back, motion setting toggled mid match, tab hidden through the end and mid match,
  result ending with every read failing, stale match with every read failing.
- All passed. Also checked: no stake or pot in the DOM at any mutation after the match started (also with the fighter's
  read), no move word before round 1 resolved, fighter's map silent, heart buttons for the bystander only.
- One-off `getContext` check (plan, Approach 8): both pets stay beside their owners, the board stays, three heart buttons.

### VIS-05 measurement (Approach 9)
Headless Chromium, 1600 x 1000, deviceScaleFactor 1, `next dev`, runs one after another on port 3100. `main` is a
worktree of `origin/main` (`b48d5863`, the same source as this branch's base), removed afterwards. `?battle=1` does not
exist there, so `main` is `/dev/roommap-busy` without a match, and the branch is measured without and with `?battle=1`.
The plan's arena tile (61, 20) is outside the 1600 px viewport at both zooms, so "in view" rows scroll the window to it.
Each cell lists the five readings.

| Build, page | 1x over 20 ms (%) | p50 1x | 2x over 20 ms (%) | p50 2x |
|---|---|---|---|---|
| main | 0.0 0.0 0.0 0.0 0.0 | 16.7 | 99.3 98.6 97.9 96.6 96.0 | 33.3 |
| main again | 0.0 0.0 0.0 0.2 0.2 | 16.7 | 96.4 97.1 98.2 98.9 98.5 | 33.3 to 33.4 |
| branch, no match | 0.5 0.2 0.2 0.0 0.0 | 16.7 | 96.9 97.6 97.4 97.8 97.7 | 33.3 to 33.4 |
| branch, battle | 0.2 0.3 0.3 0.3 0.3 | 16.7 | 90.6 91.3 91.9 93.4 93.5 | 33.3 to 33.4 |

1x only, later runs:

| Build, page | 1x over 20 ms (%) |
|---|---|
| main | 0.0 x5 |
| main r1 | 2.7 2.9 2.6 1.0 1.2 |
| main r2 | 0.0 x5 |
| main, in view | 0.0 x5; then 1.5 1.5 1.3 0.2 0.2 |
| branch, no match | 0.3 0.5 0.5 0.5 0.5; r1 1.9 1.9 1.7 0.0 0.0; r2 3.6 4.0 7.1 9.1 8.1 |
| branch, no match, in view | 2.6 2.7 7.1 7.1 5.6; then 1.3 2.0 1.3 1.0 1.0 |
| branch, battle | 0.0 0.0 0.0 0.3 0.3; r1 0.3 0.3 0.5 1.3 2.6; r2 2.9 4.0 6.0 6.2 6.0 |
| branch, battle, in view | 3.8 2.6 3.4 3.1 1.3; 0.0 x5; 2.7 3.1 2.2 2.6 3.6 |

Verdict:
- p50 16.7 ms at 1x in every reading: **pass**. 2x median not above the highest `main` reading (33.3 to 33.4): **pass**.
- "0.0% of frames over 20 ms at 1x in every reading": **not shown**. The battle runs mostly read above 0.0%, but so do
  some `main` runs (up to 2.9%) and branch runs without a match (up to 9.1%, above the battle run that followed). This
  machine's noise is larger than any difference the match makes; a quieter machine or a real device is needed to close
  this line.

### Screenshots
`work/tickets/SIM-266/screenshots/`: the states of Approach 8, all viewed, plus `map-play.gif` (one match, 35 KB).
Fixed after viewing: the forfeit's second line was clipped and lost its space; the attack slashes merged into a block;
the `map-choose` demo state was really a reveal.

### Differences from the plan
- `arenaStageOf` (in `useArenaScene.ts`) builds the overlay stage, so `RoomMap` and the busy demo share it.
- The announcer's rules are pure functions in `arena-scene.ts` (`announceStep`, `stillTrue`), tested without a DOM. Each
  event of a match is said once even if the match leaves the answer and returns. (Not true in attempt 1: the line was
  spoken again; fixed in attempt 2.)
- A map too small for the board both above and below the arena takes the clamped place that covers less of the arena.
- The last round's marker reads "Last: Round 2" (plan: "Round 2"), so it is not read as the current round.
- "No damage" is on the status line, when neither side was hit.
- The demo's map states live in `MapDemo.tsx`. Below zoom 1 it uses a larger room, so the board has space.
- `map-result` with a draw or void shows both pets standing, from made-up rounds.

### Out-of-plan files
- `src/ui/pet-battle/useRoomBattle.ts`: it dropped the server clock, which the map needs for round instants and effects.
  Returns `snapshot` (`{ roomId, state, clock }`) beside `state`.
- `src/app/dev/pet-battle/MapDemo.tsx`, `src/ui/roomlayout/useArenaScene.test.ts`: new files beside planned ones.

### Not tested
- A real database, two real members, a real phone, Firefox or Safari, a real screen reader.
- `CheckinPage` with a signed-in session (its change is one line).
- At zoom 0.5 to 0.6 in a small room the board still covers part of the arena, and tags and bubbles (drawn on top) can
  cover part of the board.

### Follow-ups (noticed, not done)
- A fighter who walks into another room takes their pet there during the match (spec `:2847`; plan question 1).
- With the signal stream up but a signal lost, an open challenge stays on a map until it expires (plan, Approach 3).
- Walking members' tags and speech bubbles do not avoid the board.

### Scope self-check
- Could the diff be smaller? No: every part serves a planned item; the demo is the largest optional part and the plan
  asks for it.
- Diff size: about +1410 / -29 non-test lines (about 400 of them demo), about +1040 test lines (plan estimated 550 to
  650 plus the demo).

## Attempt 2 — 2026-12-23 (rework of review attempt 1)

Correction to attempt 1: `announceStep` named each event once, but `ArenaAnnouncer` kept the old line, so the polite
region spoke it again when the same match came back (arena removed and put back, offline past `STALE_MS` and back). The
unit test only looked at `announceStep`'s new events. Attempt 1's "Not committed" line is also out of date: that work is
in commit 23554359. Attempt 2 is handed over uncommitted.

### Fixes
| Review item | Change |
|---|---|
| Issue 1 | The line in force is now part of `announceStep`'s memory, and a line that is no longer true is dropped. The component only renders it. |
| Nit: board jumps, button on the result | A viewer who can walk here (`presenceView.move`) has room for the button reserved on a match board from the start, so it does not move when **Battle** returns. `arenaBoardRect` returns `lift`, which raises the button clear of a board clamped over the arena. |
| Nit: long name squeezes the pet | The pet's name on the open board keeps up to 56 px and does not shrink; the challenger's name gives way. The stake never truncates. Spacing moved from the row's gap to the separators, so "Lan" stays whole beside a 1,000 cookie stake. |
| Nit: two shibas | `MapDemo.tsx` gives Hà `pet.corgi`. |

Trade-offs of the board nit:
- With 96 to 143 px above the arena, a checked-in viewer's match board now sits below the arena for the whole match, also
  while far from it. Others keep the placement of attempt 1. Plan, Approach 1 reserved the button's space only while it
  shows.
- Where the board fits neither above nor below, a viewer with button room gets the lower clamped place, which covers more
  of the arena than the upper one (about 34 px against 25 px at zoom 0.6 in a 10 x 9 room). The button stays off the board
  while the map is at least 140 px high.

### Tests, written first
`ArenaBoard.test.tsx` *a match that goes away and comes back says nothing again*: the live region's text over match, null,
same match, for an open challenge, a running match and a result, and that the next event is still said. The rule was first
moved unchanged from the component into `announceStep`; before the fix all 4 failed (26 other tests in the two files
passed), after it they pass. Also added: the open row's classes, and `arena-board.test.ts` cases for the button staying off
the board.

### Checks (actual output summary)
- format:check: exit 0
- typecheck: exit 0
- check:layers: 2721 files, no violations
- test: 1067 files passed, 1 skipped; 11591 tests passed, 7 skipped
- build: exit 0; check:dev-bundle: no dev-token strings
- test:db: not run (no server code changed)
- VIS-05: not measured again

### Browser checks (Chromium, `next dev`, temporary page removed afterwards)
Real `RoomMap`, `useRoomBattle`, `createBattleApi` and `arenaButton`; 129 of 129 checks passed.
- Announcer: open, match and result, each with the arena removed and put back; offline past `STALE_MS` and back
  mid-match. Three lines were spoken in all: opened, started, result.
- Layout: 390 and 900 px wide, zoom 0.6, 0.8 and 1, arena rows 3 and 4, near and not near. The match board did not move
  as the result appeared; **Battle** and **Accept** did not overlap the board.
- Open row with long names at zoom 0.6, 0.8 and 1: the stake is whole, and the name and pet keep readable widths.
- At zoom 0.6 in this small room the name tags, drawn on top, cover the names on the board (unchanged limit).

### Screenshots
Retaken: `zoom-06`, `zoom-3`, `open`, `390-open`, `top-edge`, `arena-removed`, `pets-butterfly`, `map-play.gif`.

### Out-of-plan files
None new.

## Attempt 3 (rework of review attempt 2, on HEAD 069472d4 with origin/main merged)

### Fixed (Issue 1 only)
- `arenaBoardRect`: a match board that does not fit below the arena now ignores the button's space. It goes above the
  arena when `art.top >= height + gap`, otherwise it takes attempt 1's place (the one covering less of the arena).
  The open-challenge rule is unchanged. Attempt 2's `!o.button` condition caused the blocker.
- No case was found where this rule hides a pet that another placement would show.

### Files touched
- `src/lib/sprites/arena-board.ts`: required because the blocker is in this rule.
- `src/lib/sprites/arena-board.test.ts`: required for the tests below.
- `work/tickets/SIM-266/screenshots/390-checked-in-{reveal,result}.png`: new.

### Tests
- A 16 px pet bottom-centre in its box is clear of the match board: 10 x 9, zoom 0.6, arena rows 4 and 5, `button: true`.
- Table over every arena position of 10x9, 12x9, 14x10, 16x10, 20x12 and 24x16 at the fit zoom of a 356 x 590 frame, for
  not checked in, checked in and near: each fighter box and 16 px pet is covered no more than with attempt 1's rule; none
  is half covered when some `top` avoids it; near: the button stays off the board from 44 px down (above the result line).
- "keeps the button off the board" now lists only positions where both fit ((1, 4), (1, 6)).
- Before the fix: 12 of 28 tests failed (both new single cases, and checked in and near in 12x9 to 24x16). After: all pass.

### Positions where every placement covers part of a pet (always less than half)
- 16 x 10, arena row 4 (zoom 0.6): up to 40% of a 16 px pet, 14% of a fighter box (browser: 0.37).
- 20 x 12, arena row 5 (zoom 0.5): up to 38% of a 16 px pet (browser: 0.28).
- No position leaves every placement with a pet at least half hidden.

### Checks
- `pnpm format:check`: exit 0.
- `pnpm typecheck` + `pnpm check:layers`: exit 0; 2728 files, no violations.
- `pnpm test`: 1070 files passed, 1 skipped; 11636 tests passed, 7 skipped.
- `pnpm build`: exit 0. `pnpm check:dev-bundle`: no dev-token strings in .next/static.
- `pnpm test:db`: not run (no server or database change in this attempt).

### Browser (real `useRoomBattle`, `createBattleApi`, `arenaButton`, `RoomMap` fit zoom; temporary page, removed)
- 390 x 844; six rooms, every arena row (column 3), not checked in / checked in / near; choose, reveal, result:
  1740 of 1740 checks passed (no pet half hidden, board does not move, button off the result line and shown at the
  result for a near viewer, no page errors, tags off the board wherever a tag row is free).
- Name tags still move off the board after the merge. The harness put desks directly above and below the arena; in 147 of
  its sessions a desk close under the board had no free tag row (see Follow-ups).
- Demo screenshots not retaken: the demo passes a button only on `map-open`, and the open-board rule is unchanged.

### Follow-ups
- `layoutTags` only stacks three rows upward, so the tag of a desk just under the match board overlaps the board
  (and draws over it). Placing tags below a head, or raising the board's z-order, would need its own decision.
- Name tags of walking characters (`follow.ts`) do not treat the board as an obstacle.
- Where the board cannot fit below the arena, a near viewer's **Battle** button at the result covers the board's names
  and hearts (rooms 12x9 and larger at some rows), never the result line.

### Out-of-plan files
- None new in this attempt.

### Scope self-check
- Only the review's Issue 1: yes. No change to `review.md` or `plan.md`; no commit.
