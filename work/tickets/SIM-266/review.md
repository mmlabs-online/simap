## Attempt 1 — 2026-12-23
Verdict: REWORK

One small fault: a spectator's screen reader can hear "Pet battle started" again in the same match, which impl-log says
cannot happen. A one-line fix was tried in a throwaway copy and works. Everything else that was probed holds. The plan's
"0.0% of frames over 20 ms" line cannot be proved on this machine (see VIS-05).

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, 2867 files
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, 2721 files, no violations
- `pnpm test`: exit 0, 1067 files passed, 1 skipped; 11582 tests passed, 7 skipped (same as impl-log)
- `pnpm build`: exit 0; `/dev/pet-battle` and `/dev/roommap-busy` answer 404 and the build has no demo strings
- `pnpm test:db`: exit 0, 103 files, 1803 tests, on a throwaway local Postgres 16 (UTF-8)

### Acceptance criteria
- [x] 1. Open challenge with name, pet and stake — evidence: `arena-scene.test.ts`, `ArenaBoard.test.tsx` pass; browser probe;
  `open.png`, `390-open.png`.
- [x] 2. Both pets on the arena and not beside their owners — evidence: `arena-painters`, `depth`, `placement` tests pass;
  browser probe by painter ids, static draw list and `drawImage` calls, for bundled, 32 x 48, Butterfly and uploaded pets.
- [x] 3. Moves after the round resolves, loser lies down, both return — evidence: same tests; browser probe.
- [x] 4. No stake after the start — evidence: no 737 or 1474 in any DOM mutation, also with a fighter's read.
- [x] 5. Arena removed mid-match — evidence: probe, removed in the read and in the layout; pets back, map works.
- [ ] 6. Reduced motion, flashes, VIS-05 — icons and text, no animation and no flashing are met. The announcer planned under
  this criterion FAILED, see Issue 1. VIS-05: see below.

### Browser probe (Chromium, `next dev`, Strict Mode)
Own harness in a copy of the branch: real `RoomMap`, `useRoomBattle`, `createBattleApi`, with `fetch` answered in the page.
The copy only adds a page and a read-out of the painters and the draw list.
- Runs: spectator, fighter, reduced motion (both), clock one day ahead and behind, Butterfly (both motions), 32 x 48 pets,
  overlay `getContext` null (both motions). In each full run: older, late, hung and lost reads, failing reads, match gone,
  arena removed and back, room change, hidden and shown, motion toggled, overlay failing mid-match.
- No animation frame had a pet missing or doubled (room changes not sampled per frame). Heart buttons were on the right pets.
- Fighter walking (remote, own, both), asleep, away, without a seat, in the lobby: each pet drawn once and restored.
- Uploaded pet: a late sheet appears on the arena once. A sheet that never loads or answers 404 draws nothing on the arena,
  as beside the owner; the other pet and the board are fine.
- Fighters are told nothing. No move word before its round resolved.
- `main` against branch: draw list and render counts the same without an arena, and with an idle arena; the only DOM
  difference is the empty announcer when a room has an arena.
- 390 px: no page scroll, no text cut except names. Contrast at least 7.6:1 in both themes. **Accept** never overlaps the
  open board (32 combinations of room, position and zoom 0.5 to 3).
- Effects switch on and off once per reveal. In a quiet room there are no repaints while hidden or with reduced motion.

### The small orange pet in `zoom-06.png`
Not a duplicate. It is Nguyễn Thu Hà's own pet: `MapDemo.tsx` gives her `pet.shiba`, the same as Minh's.
- During the match the pet painters are `arena:left` (black cat), `arena:right` (shiba) and `pet:s-ha` (shiba). With idle
  animation off, `s-ha`'s shiba is the only pet in the static draw list.
- The same at zoom 0.6 and 1, idle animation on and off. Before the match `pet:s-minh` is there; during it, it is not.
- The other shots use the small room, where her pet's tile is behind Minh's desk. Below zoom 1 the demo uses a larger room.

### VIS-05
Production builds of `main` and the branch (demo gate opened in the copies), 1600 x 1000, seeded walks, interleaved runs of
14 s, nothing else running. Medians per frame:

| Zoom, page | Runs | Script ms | Main-thread task ms | rAF p95 ms | Overlay repaints | Over 20 ms, each run (%) |
|---|---|---|---|---|---|---|
| 1x main | 5 | 3.39 | 12.62 | 4.7 | 1.00 | 0 0 0 1.2 1.32 |
| 1x branch, no match | 5 | 3.21 | 12.43 | 4.5 | 1.00 | 0.24 0 0 0.96 0.6 |
| 1x branch, match | 5 | 3.22 | 12.22 | 4.4 | 1.01 | 0.24 0 0 0 0.12 |
| 2x main | 5 | 3.28 | 36.97 | 5.1 | 1.01 | 97 to 100 |
| 2x branch, match | 5 | 3.16 | 34.75 | 4.1 | 1.03 | 98 to 100 |
| 1x arena placed, no match | 7 | 3.47 | 12.50 | 4.9 | 1.00 | 0.24 4.86 0 0.12 0.12 0 0 |
| 1x same room, match | 7 | 3.40 | 12.66 | 4.8 | 1.01 | 0.12 0.6 0 0 1.2 0 0 |

- "0.0% over 20 ms in every reading": **not provable here**. As written it was not reached: 5 of 12 match runs were above 0,
  but so were 2 of 5 on `main` and 4 of 7 in the same room without a match.
- p50 16.7 ms at 1x: **met**. 2x p50 33.3 against 33.4 on `main`: **met**.
- Cost of the match: too small to measure (task time +0.16 ms a frame, well inside the spread between runs).
- Quiet room with a Butterfly: 11 to 12 repaints a second with a match, 11 to 14 without. Above 8 because the wing clock and
  the idle clock are separate; this is not new.
- The spec's own wording ("a busy room stays smooth") is supported. The 0.0% line needs a real device; the PR must say so.

### Size and the out-of-plan file
- Non-test lines: +956 product, +456 demo and fixtures. Product code is about 50% over the 550 to 650 planned. The files map
  to the plan and nothing unused was found, so this is not a blocker; the PR should state it.
- `useRoomBattle.ts`: justified. It only adds `snapshot` with the clock it used to drop; `state` is unchanged. Without it the
  map would need a second read, which the plan forbids.

### Issues
#### Issue 1 — 🔴 blocker — accessibility, impl-log mismatch
- **Where**: `src/ui/roomlayout/ArenaBoard.tsx:197` (`ArenaAnnouncer`)
- **Expected**: opened, started and result are said once each (plan, Approach 6). impl-log: "Each event of a match is said once
  even if the match leaves the answer and returns."
- **Actual**: `said` stays in state while the match is gone. The text becomes empty, and when the same match returns `stillTrue`
  is true again and the polite region is filled again. Seen in the browser when the arena is removed and put back, and when a
  page is offline past `STALE_MS` and reconnects mid-match. The unit test (`arena-scene.test.ts:246`) checks `announceStep`
  only, so it cannot see this.
- **Fix instruction**: drop an outdated announcement instead of keeping it: replace `if (step.said) setSaid(step.said);` with
  `setSaid((cur) => step.said ?? (stillTrue(cur, scene) ? cur : null));`. Better, put that rule in a pure function in
  `arena-scene.ts` and test the sequence match, null, same match: the spoken text must stay empty the second time. With this
  line in the copy, both cases said it once, and opened, started and result were still each said.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- `arenaBoardRect` reserves room for the button only while there is one. When a match ends, **Battle** returns for a near
  member, so with 96 to 143 px above the arena the board jumps from above to below as the result appears. In a 10 x 9 room at zoom
  0.6 to 0.8 the button then covers part of the result.
- With a long challenger name the pet's name on the open board shrinks to a letter or two ("P..").
- Giving Hà a different pet in `MapDemo.tsx` would avoid the question about `zoom-06.png`.

### Follow-ups (out of scope)
- `Ming verification after merge` (plan): two members and a spectator; one match on a real phone; an Admin removing the arena
  mid-match. Add: frame times of `/dev/roommap-busy?battle=1` on a real device.
- A fighter's pet in another room during the match (plan question 1).
## Attempt 2 — 2026-12-23
Verdict: REWORK

Issue 1 of attempt 1 is fixed. The fix for the board nit causes a new fault: on a phone, in ordinary room sizes, the match
board now covers the arena and both pets for every checked-in viewer. Attempt 1 did not do this.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, 2867 files
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, 2721 files, no violations
- `pnpm test`: exit 0, 1067 files passed, 1 skipped; 11591 tests passed, 7 skipped (same as impl-log)
- `pnpm build`: exit 0; `check:dev-bundle`: no dev-token strings
- `pnpm test:db`: exit 0, 103 files, 1803 tests, on a throwaway local Postgres 16

### Acceptance criteria
- [x] 1. Open challenge — evidence: browser probe; the stake is whole and name and pet are readable with long names.
- [ ] 2. Both pets on the arena for every viewer — FAILED for checked-in viewers of small maps, see Issue 1.
- [x] 3, 4, 5 — evidence: attempt 1; the delta does not change them. Stake and announcer probed again below.
- [x] 6. Reduced motion, flashes, announcer — evidence: probe below. VIS-05 as judged in attempt 1: the spec's wording is
  supported, the plan's "0.0%" line is not provable here. The delta adds no work per frame, so it was not measured again.

### Browser probe (same harness as attempt 1, real `arenaButton`)
- Announcer, with and without reduced motion: the arena removed and put back, and the match gone from the answer and back, each
  for an open challenge, a running match and a result; offline past `STALE_MS` and back; a second and third match right after
  another. Each event was said once (7 lines for 3 matches). A fighter heard nothing. 26 of 26.
- No stake in the live region or the DOM after the start, also with a fighter's read.
- Layout at 390 and 1100 px, zoom 0.6, 0.8, 1 and 3, nine arena positions including the top edge, near, far and not checked
  in, long names: **Accept** and **Battle** stay off the board, and the match board does not move when the result appears.
  1730 of 1730. The same run showed how much of the arena the board covers, see Issue 1.

### Trade-offs stated in impl-log
- Board below the arena for checked-in viewers with 96 to 143 px above it: **accepted** where it fits below. A steady board
  is better than a jump at the result, and the pets stay visible.
- Lower clamped place when it fits neither above nor below: **not accepted**, see Issue 1. impl-log gives one case (34 px
  against 25 px); other arena rows are far worse.
- Name tags over the board at zoom 0.6 in a small room: **accepted**. Tags are drawn on top by plan and the state line has
  the names. It is worse in the lower place, so Issue 1's fix also helps.

### Issues
#### Issue 1 — 🔴 blocker — AC 2, regression of attempt 2
- **Where**: `src/lib/sprites/arena-board.ts:45-51` (`!o.button &&` in `onTop`), with `buttonRoom` in
  `src/ui/roomlayout/RoomMap.tsx:759-763`
- **Expected**: every viewer sees the two pets on the arena during the match.
- **Actual**: when the board fits neither below nor above with the button's 48 px, it is clamped to the bottom of the map, over
  the arena. In a 10 x 9 room at zoom 0.6 with the arena in row 5, the board covers all of the arena and both pets for the
  whole match, near or far. A viewer who is not checked in sees both pets there. The check-in map opens at its fit zoom, so
  phones get this by default. Arena rows where a 16 px pet is at least half hidden, by the real function in a 356 x 590 frame:

  | Room (tiles) | Fit zoom | Attempt 2 | Attempt 1 |
  |---|---|---|---|
  | 12 x 9 | 0.9 | 5 | none |
  | 14 x 10 | 0.7 | 5, 6 | none |
  | 16 x 10 | 0.6 | 5, 6, 7 | none |
  | 20 x 12 | 0.5 | 6 to 9 | none |
  | 24 x 16 | 0.4 | 8 to 11 | none |

- **Fix instruction**: for `kind: "match"`, when the board does not fit below, ignore the button's space: put it above when
  `art.top >= height + ARENA_BOARD_GAP`, else use attempt 1's rule (the clamped place that covers less of the arena). Keep the
  present rule for `kind: "open"`, where no pet is on the arena. **Battle** then overlaps the top of the board (names and
  hearts, not the result line) in these small maps, only for a near member and only while the result shows; that is
  acceptable. Tried in the copy: no row in the table is hidden any more, the board still does not move, and the only overlaps
  are those. Add a test that a 16 px pet (bottom-centre in its box) is clear of the match board in a 10 x 9 room at zoom 0.6, rows 4 and 5, with
  `button: true`, and limit the existing "keeps the button off the board" cases to positions where both fit.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None.

### Screenshots
The seven retaken screenshots and a late frame of the GIF were viewed and are correct; Hà's corgi is the extra pet in
`zoom-06.png`. None shows a checked-in viewer's match board, which is why Issue 1 is not visible in them.

### Nits (do not block)
- An open challenge's board can still move when a member walks up and **Accept** appears. No pet is on the arena then.

### Follow-ups (out of scope)
- As in attempt 1.
## Attempt 3 — 2026-12-23
Verdict: PASS

Issue 1 of attempt 2 is fixed: no pet is half hidden in any position tried, for any viewer. One limit should be known before
battles are switched on: name tags can cover the result line (see Leftovers). The approved plan draws tags on top, so it is
not a fault of this ticket.

### Checks (run by reviewer, on HEAD with `origin/main` f46c3da5 merged)
- `pnpm format:check`: exit 0, 2874 files
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, 2728 files, no violations
- `pnpm test`: exit 0, 1070 files passed, 1 skipped; 11636 tests passed, 7 skipped (same as impl-log)
- `pnpm build`: exit 0; `check:dev-bundle` clean; `/dev/pet-battle` and `/dev/roommap-busy` answer 404
- `pnpm test:db`: exit 0, 104 files, 1810 tests, on a throwaway local Postgres 16
- The merge changed no file of this ticket; next to it only `follow.ts` (BUG-039). The delta is `arena-board.ts` and its test.

### Acceptance criteria
- [x] 1. Open challenge with name, pet and stake — evidence: tests; browser probe; the stake is whole at every zoom tried.
- [x] 2. Both pets on the arena for every viewer, not beside their owners — evidence: table below; the attempt 1 scenarios again
  (spectator, fighter, reduced motion, Butterfly, 32 x 48, overlay failing): 746 of 747. The one failure is the harness's box
  check on a Butterfly that circles past the map edge; its button is kept inside the map.
- [x] 3. Moves after the round resolves, result shown, pets return — evidence: same run.
- [x] 4. No stake after the start — evidence: announcer and stake probe, 26 of 26, also with a fighter's read.
- [x] 5. Arena removed mid-match — evidence: same run.
- [x] 6. Reduced motion, flashes, VIS-05 — evidence: attempts 1 and 2. The spec's "stays smooth" is supported. The plan's "0.0%
  of frames over 20 ms" is still not proved on this machine; the PR must say so. The delta adds no work per frame.

### Board position (own harness, real `RoomMap` fit zoom, `useRoomBattle`, `arenaButton`)
| Run | Positions | Result |
|---|---|---|
| 10x9, 12x9, 14x10, 16x10, 20x12, 24x16 in a 356 px wide frame, fit zoom 1.1 to 0.4; every arena row; columns at both edges, 3 and the middle; checked in, near, not checked in; choose, reveal, result | 696, 3 phases each | 10908 of 10908 |
| The same with desks directly above and below the arena | 696 | 10908 of 10908 |
| Zoom 0.6, 0.8, 1, 1.5, 2 and 3, arena at the top, bottom and between; 32 x 48 pets at fit zoom in a 388 px frame | 624 | 9988 of 9988 |

- Most of a pet covered: 0.20 in 16x10 row 4, 0.31 in 20x12 row 5, 0.15 in 10x9 row 3 at zoom 0.6. Everywhere else: 0.
- The match board did not move from choose to result.
- **Battle** showed only for a near viewer at the result. Where it overlaps the board it never touched the result line or the
  forfeit line.

### Leftovers listed in impl-log
- **Part of a pet covered at two positions**: accepted. At most a third in the browser, no better place exists there, and the
  board carries names, HP and moves.
- **Tags of desks close under the board**: accepted for this ticket. With at least one free row between arena and desks, no tag
  covered half of the result text (24 of 232 positions a little, per viewer kind). With desks touching the arena, 73 of 232 did.
  It is the same for every viewer kind.
- **Walking tags**: accepted, but impl-log understates it. It also holds for people standing still. When the board is above the
  arena, members standing right behind the arena are under the board and their tags lie over the result line: 23 of 60
  tiles tried in three such rooms, 0 of 75 where the board is below. Fighters stand near the arena, so this will be seen. The
  loser lying down stays visible and the state line has the result. Plan, Approach 6: "Tags of walking members do not avoid
  it; they are drawn on top."

### Issues
None.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None.

### Screenshots
`390-checked-in-reveal.png` and `390-checked-in-result.png` are correct: the board is above the arena, both pets are visible, and
the forfeit line is whole.

### Nits (do not block)
- At zoom 0.4 with the arena in row 0 or 1, **Accept** overlaps the open board by 2 to 8 px. The text stays readable. Attempt 1
  has the same rule.

### Follow-ups (out of scope)
- Recommended before battles are switched on (SIM-267): keep name tags off the board, or draw the board above them
  (`layoutTags`, `follow.ts`). Ming should choose, since it changes a rule of the approved plan.
- `Ming verification after merge` (plan): two members and a spectator; one match on a real phone; an Admin removing the arena
  mid-match. Add frame times of `/dev/roommap-busy?battle=1` on a real device.
- A fighter's pet in another room during the match (plan question 1).
