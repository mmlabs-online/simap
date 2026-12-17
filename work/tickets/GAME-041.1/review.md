## Attempt 1 — 2026-12-17
Verdict: PASS

Reviewed `origin/main...HEAD` (HEAD 1b218df6, base fa14a1b1). Plan approved by Ming in batch 2026-12-17-3 with the defaults for Decisions 1-7.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0, "Types generated successfully". tsc reported no errors.
- `pnpm check:layers`: exit 0, "check-layers: 2481 files, no violations".
- `pnpm test`: exit 0, "Test Files 980 passed | 1 skipped (981); Tests 10316 passed | 7 skipped (10323)". These numbers match impl-log.
- `pnpm build`: exit 0, "Compiled successfully".
- Scope:
  - `git diff --stat origin/main...HEAD` shows no change under `src/server`, `src/app/api`, `src/lib/realtime`, `src/lib/presence`, `*.snap`, `placement.ts`, `walk.ts`, `remote.ts` or `idle.ts`.
  - No added `fetch(`, `apiFetch`, `localStorage`, `sessionStorage`, `document.cookie` or `process.env` lines.
  - Every changed file is in the plan's file table.

### Acceptance criteria
- [x] **AC1: off-seat rest tiles are deterministic, never shift a seat pet, and no two pets share a tile.**
  - Allocator, `src/lib/sprites/pet-follow.ts:27-58`:
    - Reserves the seat rests with `dx === 0`.
    - Places owners in seed order through `restTiles`, with the new `reserved` / `order` options (`pet.ts:80-100`).
    - Stand order is behind, left, right (`pet-follow.ts:51`). Sit order is literal OQ-253.
    - Its only inputs are `rest` destinations, so it does not depend on timing.
  - Tests:
    - `pet.test.ts` restTiles options (l.282, 290, 300).
    - `pet-follow.test.ts` describe "offSeatRests (GAME-041.1)", which covers:
      - 4 facings;
      - seat tiles reserved, with the rests object not mutated;
      - an overlap seat rest reserves nothing;
      - the lower id wins and shuffled input gives the same result;
      - owner tiles count as taken;
      - a 200-set seeded fuzz (no shared non-overlap tile, none on a reserved tile);
      - sofa end, sofa middle and 1-deep sofa;
      - a public chair facing e;
      - the key format.
  - Stamping equals drawing:
    - `petRestTile` with `owners` is `offSeatRests(others + m)` (`pet-follow.ts:91-104`), tested with "petRestTile with owners equals offSeatRests …".
    - `move.ts:159-160, 283, 405` pass `c.pets?.owners`.
    - RoomMap draws from the same function over the same `restOwners` (`RoomMap.tsx:286-297`).
    - The `ownMove` / `remoteMove` wiring tests pass.
  - Goldens: no `.snap` change and no `placement.ts` change.
- [x] **AC2: off-seat sleep after 60 s, wake on stand-up, standing pets never sleep.**
  - `offSeatSleepers` returns only `sit` with `walk === null` (`pet-follow.ts:64-72`).
  - Keys are `spot:x,y|seed`, distinct from the seat key: `pet.test.ts:318`.
  - Sleep timeline test: 59 999 → awake, 60 000 → asleep, stand → dropped, sit again → restart.
  - `depth.test.ts` describe "off-seat rests (GAME-041.1)" (l.488 ff):
    - drawn once as `pet:spot:x,y`;
    - `sleep` + `zzz:spot:x,y` after 60 s;
    - the painter is gone once the owner walks;
    - a standing owner's pet is a static `sit` with no zzz, even with a 70 s old `since`.
  - Held-key chain:
    - `settle` logic is unchanged (`move.ts:281-286`; only `owners` is passed through).
    - The GAME-041 chain rows "seat" and "sofa" and the continuity test pass unmodified.
    - The new row "standing past a reserved behind tile" asserts identical `t0`s with and without a pet and a `2 * STEP_MS` tail.
    - The new "continuity across a chain whose first step has a 2-step bridge" uses the same `maxJump` bound as the existing test.
- [x] **AC3: reduced motion gives a static sit with no zzz; performance within the VIS-05 bar.**
  - Reduced motion:
    - `restingPets(undefined, …)` returns `NO_PET_RESTS` (tested).
    - `depth.test.ts` "reduced (no pets input): … static sit frame on its OQ-253 tile; no zzz".
    - `list.pets` is set only when `art.pets && art.idle` (`placement.ts:1035`).
  - Performance: my re-check below.
    - 1x passes.
    - 2x shows no measurable regression, but the plan's literal "p50 16.7 ms at both zooms" fails on `main` too. Ming should accept this in the PR; see the AC3 note.

#### AC3 re-check (reviewer)
Method:
- Same as the plan: `next dev`, Playwright headless Chromium, deviceScaleFactor 1, 1600x1000, `/dev/roommap-busy`, 4 s load + 14 s settle, 5 readouts 2 s apart.
- "main+fix" is a temporary worktree of origin/main fa14a1b1 with only the two demo fixes applied. It was removed afterwards, and the dev servers were stopped.
- Raw output: `/tmp/claude-0/s/925399088221/scratchpad/rv/ac3-review.txt`.

| Build | Pair | Zoom | "over 20 ms" (5 samples) | p50 | p95 |
|---|---|---|---|---|---|
| main+fix | 1 | 2x | 79.9 / 83.8 / 90.5 / 97.8 / 100.0% | 33.3 | 50.0-50.1 |
| branch | 1 | 2x | 96.8 / 96.6 / 98.1 / 98.0 / 99.2% | 33.3-33.4 | 50.0-50.1 |
| main+fix | 2 | 2x | 94.8 / 94.8 / 98.1 / 99.6 / 99.6% | 33.3-33.4 | 50.0-50.1 |
| branch | 2 | 2x | 99.2 / 98.5 / 95.0 / 91.1 / 90.8% | 33.3-33.4 | 50.0-50.1 |
| branch | first 1x run | 1x | 0.2 / 0.2 / 0.0 / 0.0 / 0.0% | 16.7 | 16.7-16.8 |
| main+fix | 1x | 1x | 0.0 / 0.0 / 0.0 / 0.0 / 0.0% | 16.7 | 16.8 |
| branch | 1x (again) | 1x | 0.0 / 0.0 / 0.0 / 0.0 / 0.0% | 16.7 | 16.7 |

What the numbers show:
- 2x is saturated on both builds. Headless software rendering gives about 30 fps, so `main` reaches 80-100% "over 20 ms" as well.
- The ranges overlap from run to run:
  - impl-log run 1: branch lower than main;
  - impl-log run 2 and my pair 1: branch higher;
  - my pair 2: mixed.
- So the branch is not consistently worse. The medians are 33.3-33.4 on both builds. The 0.1 ms in pair 1 is one readout quantum, not a regression signal.
- 1x: the two 0.2% samples (1 frame of 600) came from the first 1x run after the dev server started. An alternating re-run was 0.0% on both builds.

Judgement:
- The 1x bar is met.
- The plan's "p50 16.7 ms at both zooms" cannot hold at 2x on `main` either, now that the demo really animates. Its "branch 2x median not above the highest main sample" also cannot separate 33.3 from 33.4.
- I do not count either as a regression or as rework for the implementer. Ming should accept the revised 2x reading as the software-render baseline in the PR, or check 2x in a real GPU browser.

Screenshots (implementer's; I viewed the asleep one, which shows 3 sofa pets on side tiles with zzz):
- `/tmp/claude-0/s/925399088221/scratchpad/ac3/run1/sofa-branch2-2x.png`
- `/tmp/claude-0/s/925399088221/scratchpad/ac3/run1/sofa-asleep-2x.png`

#### Busy-demo claim (verified)
The stall on `main` happens as follows:
- `WalkLayer`'s rAF effect is keyed on `[walking, ownWalk, remoteWalkKey]` (`WalkLayer.tsx:262`).
- When all demo walks finish, `draw()` calls `onDone` and returns `false`, so the loop stops.
- On `main` the demo's `onDone` replaced the list with a new non-empty one in one update. `walking` stayed `true`, the own motion rests (no walk) and there are no remote walks, so the effect never re-ran.
- The 125 ms timer path only draws when `cur.walks.length === 0`.
- So after the first round (about 4 s) the canvas was redrawn only by layout effects on prop changes.
- The earlier GAME-040/041 busy readings therefore measured an essentially idle canvas.

The two demo fixes are correct and confined to `src/app/dev/roommap-busy/BusyRoomDemo.tsx`:
- l.187-194: an empty commit, then the next walks 50 ms later.
- l.58/67: `[stay, stay]` instead of a one-node path. `walkDir(a, undefined)` throws on a one-node path.

The real check-in map cannot hit the same stall:
- Presence walks end through `finish = setState(skipAll)` (`useWalks.ts:132`), and `skipAll` returns `NO_WALKS` (`walk.ts:440`). The list always passes through empty.
- New presence walks are added from a layout effect, so they commit after that empty commit, which restarts the effect.
- The own loop restarts on each new walk object (`ownWalk`), and remote loops restart on the walk's `t0` (`remoteWalkKey`).
- No finding. The implementer's follow-up (add `walks` to the deps for robustness) is reasonable.

### Issues
None blocking.

### Old expectations changed (focus 4, checked with `git diff origin/main...HEAD -- '*.test.ts'`)
The only removed `-` lines are:
- the 4 updates the plan names:
  - `pet-follow.test.ts` "behind blocked" (now left/right, plus an all-blocked overlap case);
  - `pet-follow.test.ts` "sit" ((6,3) → (5,3));
  - the `petRestFrame` call shape;
  - `move.test.ts` "petTailMs is in duration" (`STEP_MS` → `2 * STEP_MS`, other assertions unchanged);
- 2 import lines (`pet-follow.test.ts`, `depth.test.ts`).

Each change follows from the approved defaults (Decisions 2 and 4, literal OQ-253) and is recorded in impl-log with old and new values. No other existing assertion changed.

### Rules (CLAUDE.md)
No violations found.
- R1: the new logic is in `src/lib/sprites`, and the ui files import lib only; `check:layers` is clean.
- R2, R6 and R7 are not touched.
- R3: no env.
- R4: all files are in the plan, and the demo fixes are inside a planned file and justified.
- R5: checks are green and the new logic has tests.

### Blockers from review agents
None (no review-trigger path changed).

### Nits (do not block)
- `BusyRoomDemo.tsx:191`: the 50 ms `setTimeout` is not cleared on unmount. On a paint failure, `onDone` can fire on each `draw()` and queue duplicate plans. This is a dev page only.
- `RoomMap.tsx:302-307`: the `sleepers` memo reads `restOwners` through the closure while keyed on `sleepKey`. That is correct today, because it reads only seed, `rest.kind` and `walk`, but it would go stale if `offSeatSleepers` ever read more fields. A comment would help.
- `ownMove.ts` / `remoteMove.ts` `restsOf`:
  - RoomMap always supplies `getPetOwners` (an array), so walks are now pet-stamped even when `petRests` is undefined (no seat pet in the room).
  - This was planned, and it makes a pet owner's walk consistent in such rooms.
  - It is noted only because it changes behaviour outside the off-seat case.

### Follow-ups (out of scope)
- Cross-browser agreement for **standing** owners depends on `rest.dir`:
  - Remote targets carry only `x, y, sit` (`remote.ts:73-96`), so a remote standing character's facing is the last step of the path that browser computed. For an unreachable or unseen target it is `g.dir ?? "s"`, and a kiosk `face` turn is local only.
  - So two browsers can disagree on a standing pet's tile, and through the allocator on a later owner's tile.
  - Sit spots have a fixed facing and agree.
  - This existed before (the GAME-041 behind tile), and §10 server-shared pet positions are out of scope. Ming's two-browser check may show it; sharing the facing in the position payload would fix it.
- `WalkLayer` rAF effect: also restart when `walks` changes identity (implementer's follow-up).
- AC3 at 2x: a real GPU browser run, or Ming accepts 33.3 ms p50 at 2x as the headless baseline for future busy-room bars.
- Unchanged from the plan: the OQ-253 revision for tiles covered by furniture art; hiding the zzz of a fully hidden pet; the `petFrameKey` repaint for sleeping pets with missing frames; the busy-fixture member id order.

### Ming verification after merge (carried to the PR)
- On the real check-in map, in light and dark themes:
  - Sit on a sofa with a pet and wait 60 s: zzz appears.
  - Stand up: the pet wakes and follows.
  - Sit on a public chair.
  - Stand next to a desk whose pet rests behind you: your pet takes a side tile.
  - Hold an arrow key from a sofa and from the seat: no pause.
- Two accounts in two browsers: each off-seat pet is on the same tile in both browsers (see the standing-facing follow-up).
- Reduced motion on a real device: the sofa pet shows the static `sit` frame, no zzz.
