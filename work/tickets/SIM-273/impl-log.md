## Attempt 1 — 2026-12-23

### Files touched
| File | Required because |
|---|---|
| `src/lib/pet-battle/arena-scene.ts` | `hpBefore`; `last.damage` from the moves |
| `src/lib/sprites/arena-painters.ts` | `HIT_MS`, `revealPose`, pose in painters and frame key, `EFFECT_Y` -1 and 14 |
| `src/lib/sprites/arena-board.ts` | 64 px match board, heart places, `lift` |
| `src/ui/roomlayout/useArenaScene.ts` | `keepT0`, `useArenaStage`, `useHitLanded`; `arenaStageOf` takes `t0` |
| `src/ui/roomlayout/ArenaBoard.tsx` | New rows, hearts, floating number, `reveal` and `reduced` |
| `src/ui/roomlayout/RoomMap.tsx` | Wiring, hearts independent of `arenaFailed`, obstacles |
| `src/ui/roomlayout/ArenaOverlay.tsx` | `z-20` on the button |
| `src/ui/copy/pet-battle.ts` | `lastRound` became `last: "Last:"` |
| `src/app/globals.css` | `.arena-loss` |
| `src/app/dev/pet-battle/{page.tsx,MapDemo.tsx}` | `map-fight`, `late`, `moves=all`, `minZoom` 0.4, an id per loop |
| `src/app/dev/roommap-busy/{BusyRoomDemo.tsx,busy-fixture.ts}` | The hook, an id per loop, hearts that fit the round |
| `docs/spec-v1.md` | GAM-11 text |
| `work/tickets/SIM-273/screenshots/` | GIF `all-moves.gif` and 7 screenshots |

`work/tickets/SIM-273/ticket.md` was already modified in the worktree; this attempt did not edit it.

### Tests added / changed
- `arena-scene.test.ts`: "hpBefore is the HP before the last round" (hit, tie, miss, third hit, no past round), "a round stored with damage 2 counts as 1".
- `arena-painters.test.ts`: the plan's pose, hands, distance, reduced motion and upload/Butterfly tests; "at most 10 frames in a reveal" replaces "at most 4".
- `arena-board.test.ts`: hearts tests, button off the hearts, open board unchanged; phone table now requires 0 cover of pets and hearts (`firstRule`, `someCover` removed). It passes without loosening.
- `useArenaScene.test.ts`: "a later read of the same round keeps t0; ..."; calls pass `t0`.
- `ArenaBoard.test.tsx`: hearts change with the hit, reduced motion, no hearts on the board, "Last:" once; height 64; stored damage 2 shows "-1".
- `RoomMap.test.tsx`: hearts for both fighters, none for an open challenge.
- The SIM-266 tests the plan lists as unchanged pass unchanged.

### Checks (actual output summary)
- format:check: pass ("All matched files use the correct format", 2891 files).
- typecheck: pass. check:layers: pass (2745 files, no violations).
- test: first full run **failed** (4 tests in `check-tokens.test.ts` and `screen-tokens.test.ts`: arbitrary px classes and the legacy `text-primary` in `ArenaBoard.tsx`). Fixed; rerun 1077 files passed, 1 skipped; 11711 tests passed, 7 skipped. No timeouts.
- build: pass.
- test:db: **not run** (CI only; no DB or server change).

### Browser checks (`next dev`, Playwright, deviceScaleFactor 2)
- Zoom 0.4, 0.6, 1, 3 with small, large, Butterfly and uploaded pets; top row; 390 px: board 200 x 64, pills do not overlap each other or the board, no move or status text cut ("Scissors -1", "No choice -1", "Last:" with Scissors twice).
- All nine pairs and four missed choices: hearts, "-1", status correct (GIF `moves=all`, instant reads).
- Hit about 1.25 s after the round; a read every 50 ms plays it once. `late=600` and `1000`: hit at the same instant. `late=1500`: end state at once. `late=1900`: new hearts, no number.
- Reduced motion: end state from the first frame, no `.arena-loss`, 0 document animations.
- Give up during a reveal: straight to the result (checked with a temporary `MapDemo` edit, reverted).
- Page not running over the hit: emulated by blocking the main thread from 0.8 to 1.6 s; hearts were updated right after. A real hidden tab was not tested.
- Overlay `getContext` null: hearts and board stay and change at the hit.
- A lost signal was only emulated with `late=`; the real stream was not cut.

### Later change in this attempt: hands behind the pets
- `arenaPainters`: the hands are `pet` painters like the two pets, so `sortPainters` puts them first by id (`arena:fx:*` before `arena:left`); masks and characters in front are unchanged. The spec bullet says the hands are behind the pets.
- Test added: `arena-painters.test.ts` "the hands are behind both pets; furniture masks them and a character in front sorts after".
- Rerun: format:check, typecheck, check:layers pass; sprites, roomlayout and pet-battle tests 112 files / 1876 passed; full `pnpm test` 1077 files passed, 1 skipped, 11712 tests passed, 7 skipped. `pnpm build` rerun after it: pass. `test:db` not run.
- Browser (zoom 3): large, small, Butterfly and uploaded pets, left win, right win, tie, reduced motion. No face hidden; hands readable at rest and with reduced motion. All screenshots and the GIF were regenerated.

### Criterion 7, performance
The browser measurement (plan Approach 6) was **not run**, by Ming's decision of 2026-12-23. "No measurable time per frame" rests on the repaint cap test (at most 10 frames in a reveal) only. It is not measured.

### Deviations
- **Hands behind the pets** (change asked before review): the plan drew the hands over the pets, which hid a lunging 32 x 48 pet's face at the hit. They are now painted behind both pets (`EFFECT_Y` unchanged), so no face is covered. The other side of it: at the hit a lunging large pet hides most of the lower hand for about 0.5 s (on a win by the left pet the lower Scissors hand is almost wholly hidden; the upper hand and the board stay). At rest both hands are readable.
- The hands test lets the light outline of a spark pet's lower hand touch the top row of a standing 16 px pet (the ink does not), which is what `EFFECT_Y` 14 gives.
- The floating "-1" has a `bg-surface` pill: without it the ink was hard to read over the arena ropes.
- "`text-primary`" of the plan is the `text-text-primary` token; the hearts are dark.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- At zoom 0.4 the floating "-1" can lie over a nearby name tag for 625 ms, and a speech bubble covers part of the board (the latter is in the plan).
- The fighters' sheet still says "loses 2 hearts" for a round stored before D247 (plan).
- After SIM-272 is merged in: re-run the combined layout check.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: non-test +443 / -145 (with docs and demos); +373 / -119 without them. Tests +446 / -45. Added non-test lines are under the plan's 500; added plus removed is 588, so the reviewer should judge the split rule with that in mind. No split made.

## Attempt 2 — 2026-12-23 (rework of review Issue 1)

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/arena-board.ts` | `arenaHeartsPlace` takes `button`: with it, pills that leave no room for the button go below the arena at `max(48, foot + 4)`, unless the board would not fit under them |
| `src/ui/roomlayout/ArenaBoard.tsx` | Pills below the arena are `z-30`, so the floating "-1" that rises towards the button is drawn over it |
| `docs/spec-v1.md` | The "Without room above the arena" sentence includes the button |
| Tests | Below |
| `work/tickets/SIM-273/screenshots/top-row-button.png` | New: top row, near viewer, deciding hit. The other screenshots and the GIF did not change (no button in them), so they were not redone |

### Tests added / changed
- `arena-board.test.ts`: the phone table also asserts for "near the arena" that the button touches no heart (passes); "hearts leave the button its room in the top rows" (zoom 0.4 and 1, rows 0 to 3); "hearts stay above when the board would not fit below them".
- `RoomMap.test.tsx`: "a round just resolved keeps the old hearts until its hit". Checked that it fails when `RoomMap` passes no `reveal`.

### Checks (actual output summary)
- format:check: pass. typecheck: pass. check:layers: pass.
- test: 1077 files passed, 1 skipped; 11716 tests passed, 7 skipped. No timeouts.
- build: pass. test:db: not run (CI only).

### Browser check
`map-play` through the last hit and the result, arena rows 0 to 3, near and far, at 390 px (zoom 1.1) and at zoom 0.4 and 1. "Near" and the arena row came from a temporary edit of `MapDemo.tsx` and `RoomMap.tsx` (button on a finished battle, its room reserved all match), reverted afterwards.
- The pills did not move from choosing to the result in any of the 24 cases, and the button never touched a pill or pushed the board onto one.
- First pass: at zoom 0.4, rows 0 to 2, near, the button hid part of the "-1". Fixed with the `z-30` above; rechecked, the number is readable over the button's corner.

### What is left
- The button still covers part of the pills on some maps zoomed out below phone fit zoom, where the board would not fit under them (by calculation, sizes 8 x 6 to 20 x 12, arena rows 1 to 4; none at or above phone fit).
- The button lies over the arena art in the top rows, as the plan accepts.
- `RoomMap` needed no change: the button only appears for a member who can walk (`near` requires `steer`), for whom its room is reserved for the whole match, so the hearts do not move.

### Follow-ups (review nits, not done)
- The state line gives the new HP and "-1" about 1.25 s before the hearts change (SIM-266 behaviour, kept by the plan).
- No test fails when the timeout in `useHitLanded` is removed.
- Very uneven round trips (over 1 s one way) can bring the reveal back after "Choosing", with the "-1" again for about 0.3 s.
- On a 16 x 10 room at zoom 0.4 the board can overlap the pets or pills in rows 4 and 5.
- At zoom 0.4 a name tag and a speech bubble can cover the right pet and part of the board.

### Scope self-check
- Could the diff be smaller? No.
- Diff size of this attempt: non-test +20 / -8, tests +48 / -0.
