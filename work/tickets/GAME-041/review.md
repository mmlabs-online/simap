## Attempt 1 — 2026-12-17
Verdict: REWORK

Reviewed `claude/keen-ride-a9979z` at c14f59c9 against origin/main (74b4d96e). Plan approved by Ming in batch 2026-12-17-2 with
the default for every one of Decisions 1–10. Off-seat rests, sleep and zzz moved to GAME-041.1 under Decision 1, so their
absence is not counted here.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (2602 files).
- `pnpm typecheck` — exit 0, "Types generated successfully", tsc reported no errors.
- `pnpm check:layers` — exit 0, "check-layers: 2480 files, no violations".
- `pnpm test` — exit 0, "Tests 10276 passed | 7 skipped (10283)". This matches impl-log.
- `pnpm build` — exit 0.
- Scope grep: nothing changed under `src/server/**`, `src/app/api/**`, `src/lib/realtime/**` or `src/lib/presence/**`. The diff
  adds no `fetch(`, `apiFetch`, `localStorage`, `sessionStorage` or `document.cookie`. No High path is touched.
- Goldens: `git diff --stat origin/main...HEAD -- '*.snap'` is empty, so the placement and layout snapshots are unchanged.

### Acceptance criteria
- [x] AC1: the pet stays one tile behind at the owner's speed and ends on its rest tile (unit tests). Evidence:
  `pet-follow.test.ts:88`, `:103` and `:118-155`; `walk.test.ts` walkProgress cases; `move.test.ts:693`. All are green.
  Issue 1 below covers a real-UI path where the owner is slowed down. The unit tests do not exercise that path.
- [x] AC2: re-routes and repeated arrow steps never make the pet jump. Evidence: `move.test.ts:573`, `:590` and `:606`, the
  200-walk fuzz at `:645`, the clamp test at `:683`, and `remote.test.ts:335`. All are green. Reviewer reasoning agrees for
  re-routes in the walk phase: the new `petFrom` is `petNode(w, i)`, which is 4-adjacent to the new `path[0]` (the prefix
  tile), and the new `t0 = now - f*segMs` makes both pet position and dx continuous. Adopting a presence walk as the own walk
  (`ownMove.ts` `adopt`) reuses the same `ActiveWalk` object, so the pet fields carry over unchanged. Only the painter id
  changes, from `petw:<seed>` to `petw:own`, and that id has no visual state.
- [x] AC3: other members' pets follow with no new server data. Evidence: `remote.test.ts:326` and `:344`, the walk.test
  present/planWalk cases, `remoteMove.test.ts` "sync with petRests", and the depth painters for remote and presence walkers.
  The scope grep above is clean.
- [x] AC4: reduced motion has no follow animation, and performance stays within VIS-05. Evidence: `move.test.ts:718`;
  `startWalks` returns `NO_WALKS`; the depth.test reduced case. Reviewer spot check: `next dev` on `/dev/roommap-busy`,
  Playwright Chromium, deviceScaleFactor 1, 1600x1000. Readouts after settling: "p50 16.7 ms, p95 16.7 ms, over 20 ms 0.0%"
  twice in a row; one earlier read during warm-up showed 0.5%. Screenshots
  `/tmp/claude-0/s/925399088221/scratchpad/rv/busy-0.png` .. `busy-3.png` show every walker with its pet one tile behind it,
  on the correct side for the walking direction. This agrees with the implementer's AC4 table. I did not repeat the
  main-vs-branch 2x comparison.

### Issues
#### Issue 1 — 🔴 blocker — correctness (owner slowed down by the pet; VIS-08 "at the same speed")
- **Where**: `src/lib/sprites/move.ts:266-276` (`settle` chains a held step only at `w.t0 + w.duration`, and that duration now
  includes `petTailMs`). `src/lib/sprites/pet-follow.ts:38-42` (a stand rest whose tile behind is not `free` becomes an
  overlap of the owner's tile). `src/lib/sprites/walk.ts:154-169` (`stampPet` turns that overlap into a one-step bridge).
  `src/ui/roomlayout/WalkLayer.tsx:223` (`onOwnSettle` runs only once `mine.done`).
- **Expected**: holding an arrow key moves the owner at STEP_MS per tile whether or not the owner has a pet. The bridge hold
  approved in Q2 is "the owner holds the end pose (seated)" at the end of a walk. It does not cover pausing in the middle of
  a held-key chain.
- **Actual**: I reproduced this with the `move.test.ts` fixture, using a scratch test in
  `/tmp/claude-0/s/925399088221/scratchpad/rt/chain.test.ts`. With the owner seated at `a` and the `e` key held:
  - **With a pet**: step 1 is `t0=1000 dur=864 (lead 150, petTailMs 357)`, and step 2 starts at 1864.
  - **Without a pet**: step 1 is `dur=507`, and step 2 starts at 1507.

  The owner stands still for one full step (357 ms) after the first step while the pet walks onto the owner's tile. The cause
  is that the tile behind the owner is the chair spot, and `walkGrid` marks seat spots as not free (`walk-path.ts:110`). Every
  held-key exit from a seat is affected, and so is every exit from a sit spot, whose tile is also not free. GAME-041.1 does not
  remove the pause: with its allocator the side tiles come before the overlap, and a side tile gives a 2-tile bridge
  `[last, side]`, which means a 714 ms pause. The impl-log follow-up wrongly says GAME-041.1 replaces this case.
- **Fix instruction**: a held-key chain must start when the owner's part of the walk ends (`t0 + duration - (petTailMs ?? 0)`),
  not after the pet's bridge.
  1. In `settle`, when `m.held` is set and `done.rest.kind === "stand"`, treat the walk as finished at that owner end time.
     Chain at `Math.max(ownerEnd, c.now - STEP_MS)`. The chained `build` then stamps `petFrom = petTileAt(m, at)`. At the
     owner end that is `petNode(segs)` = `path[len-2]`, which is 4-adjacent to the new `path[0]`, so the clamp holds and the
     pet does not jump.
  2. Make sure `settle` is actually called at that moment. Today `WalkLayer.tsx:223` calls `onOwnSettle` only when `mine.done`,
     and `done` is correctly false during `petTail`. For example, also call `cur.onOwnSettle()` when the own motion has `held`
     and `walkProgress(own.walk, now).phase === "petTail"`. `settle` returns `m` unchanged when it should not chain.
     Single steps and walks without a held key keep the bridge (Q2).
  3. Add tests in `move.test.ts`:
     - A held-key chain of 4 steps from the seat, and one from a sofa sit spot, gives the same `t0` for every chained step
       with and without `who.pet`.
     - The 16 ms continuity check (`maxJump`) and the "never more than 1 tile behind" check also hold across those chains.

#### Issue 2 — 🟡 should-fix — stale `petRests` for a presence walk that starts in the commit that changes the views (Deviation 1)
- **Where**: `src/ui/roomlayout/RoomMap.tsx:251` (`useState`) and `:470-475` (layout effect keyed by `JSON.stringify`).
  Readers: `useWalks.ts:70-88` (layout effect, declared before the RoomMap effect), `ownMove.ts:262` and `remoteMove.ts:121`
  (`presence` uses `s.petRests` from the last sync).
- **Expected**: a presence walk plans with the rest tiles of the same views that produced its intent (plan Approach 7:
  "Feed the planners without a render cycle").
- **Actual**: the mechanism is correct otherwise. It cannot loop: `list` does not depend on `petRests`, the same key sets
  nothing, and the initial `undefined` → `undefined` bails out. When the key changes, the extra re-sync of
  `useOwnSync`/`useRemoteSync` is idempotent (`reconcile` keeps an unchanged target's motion).
  The stale case comes from `diffPresence` (`walk.ts:112`): a `move` intent requires the member's seed to appear at the new
  seat in `next.views`. So when a seat reassignment and its presence arrive in the same commit, `rests[to]` comes from the
  previous list and is missing or belongs to another member. The pet then ends on `path[len-2]` and snaps to the static rest
  tile when the walk ends. That is a visible 1–2 tile jump, which AC1 "ends on its rest tile" is meant to prevent.
  This is less rare than a one-off: it happens whenever views and presence change together. impl-log describes it, but under
  "Deviations" and follow-ups, without a fix.
- **Fix instruction**: in `RoomMap`, give the planners the rest tiles of the current render. Hold a ref that is assigned right
  after `list` is computed (`petRestsRef.current = list?.petRests`). Pass a getter (`() => petRestsRef.current`) to
  `useWalks` (read inside its layout effect) and to the `presence` paths of `ownMove`/`remoteMove`. Keep the value-keyed
  `petRests` state for the `sync` dependencies.
  Add a `useWalks`-level or `planWalk`-level test where a `move` intent and the new seat's view arrive together, and the walk
  gets `petTo = rests[to]` from the new list. If a test at that level is impractical, record the reasoning and the manual check
  in impl-log.

### Rules (CLAUDE.md)
No violations found.
- R1: all new logic is in `src/lib/sprites`. The `walk.ts` ↔ `pet-follow.ts` and `move.ts` ↔ `pet-follow.ts` cycles are
  type-only on one side. UI files import lib only, and `check:layers` is clean.
- R2, R6 and R7: not touched.
- R3: no env.
- R4: every changed file is in the plan's file list.
- R5: checks are green and the new logic has tests.

### Blockers from review agents
None. No review trigger path is changed.

### Nits (do not block)
- Focus area 4, walk frames: `petPoseOps` (`pet.ts:165-201`) mirrors `walk.e.<n>` for `w` unless `walk.w.<n>` exists. It falls
  back to `sit.<d>` (with `w` taken from `e` mirrored) and returns `[]` when that is missing too. This matches Q5 and the
  `petOps` convention, and the atlas has all 12 walk frames for the four built-in pets.
- Focus area 5, painter ids and depth: the ids `petw:<walk id>`, `petw:own` and `petw:remote:<seatId>` are unique; the fade
  pair of a move fallback gets two ids, `#out` and `#in`. The baseline is `(y+1)*TILE` on the unrounded row, with the pet
  drawn before the owner on a tie, which matches the GAME-040 order.
- Focus area 6, reduced motion: no walks are created and standing or sitting owners get the static `sit` frame. Correct.
- Focus area 2, sites that read `duration`:
  - `walkProgress` keeps every phase boundary of a walk that has no pet fields unchanged.
  - `origin` treats `tail` and `petTail` as at rest.
  - `walkRunning` (`move.ts:170`) and `running` (`remote.ts:35`) count the bridge as walking. That is correct for the walker
    budget.
  - `walksDone` and `mine.done` are false during `petTail`, so the rAF loop keeps painting the bridge.
  - The capped presence walk keeps `segMs` from the capped `walkMs`, so the owner's speed is unchanged, and the bridge extends
    past 4.3 s by up to 2 segments.
  - The only slowdown is the held-key chain in Issue 1.
- `RoomMap.tsx:473` carries an `eslint-disable-next-line` comment although the repo has no ESLint (D2). It is consistent with
  the existing comments in the file.

### Follow-ups (out of scope)
- In impl-log follow-up 2, the claim that GAME-041.1 replaces the overlap bridge is inaccurate (see Issue 1). GAME-041.1
  should keep the held-key chain timing test once Issue 1 is fixed.
- Ming's checks after merge (from the plan):
  - A visual pass on the real check-in map in light and dark themes: own walk-in, free moves, arrow-key steps, sitting on a
    sofa, back to the seat, check-out; and another member's pet following their character, with two accounts in two
    browsers.
  - Reduced motion on a real device: no walking pet, and the pet appears at its rest tile with its owner.

## Attempt 2 — 2026-12-17
Verdict: PASS

Re-review of rework commit 41b0d47e on `claude/keen-ride-a9979z`. Attempt 1 was reviewed at 6f342c6d. Ming's approved
Decisions still apply: Q2 (the owner holds the end pose during the bridge only when no next step is queued) and Decision 10
(a re-route during the bridge may shift the pet by at most half a tile).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0 (2602 files).
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 2480 files, no violations".
- `pnpm test` — exit 0, "Test Files 979 passed | 1 skipped (980)", "Tests 10280 passed | 7 skipped (10287)". This matches
  impl-log Rework 1.
- `pnpm build` — exit 0.
- Scope: `git diff --stat 6f342c6d..HEAD` touches `move.ts`, `move.test.ts`, `RoomMap.tsx`, `WalkLayer.tsx`, `ownMove.ts`,
  `ownMove.test.ts`, `remoteMove.ts`, `useWalks.ts` and impl-log. All eight code files were already in the ticket's diff
  and plan. Each change belongs to Issue 1 or Issue 2. No `.snap` files, no High paths and no other files are touched.

### Acceptance criteria
AC1–AC4 are unchanged from attempt 1 and stay met; the evidence there still holds and the whole suite is green. The rework
items:
- [x] Issue 1, the held-key chain is no longer slowed by the pet.
  - Code: `move.ts:272-287`. When a held key queues a step on a walk that is not a walk-out and ends standing, `settle`
    ends the walk at `t0 + duration - petTailMs`. It chains at `max(ownEnd, now - STEP_MS)`, with
    `petFrom = petTileAt(m, at)`. `WalkLayer.tsx:226` calls `onOwnSettle` during `petTail` when a key is held.
  - Tests: `move.test.ts:693` (owner-end start, Q2 hold without a held key, and `petFrom`), `:715` (identical t0 values
    from a seat and from a sofa) and `:749` (continuity).
  - Reviewer repro (scratch, not committed; `/tmp/claude-0/s/925399088221/scratchpad/rt/chain2.test.ts`). It simulates
    the WalkLayer loop frame by frame: settle when the walk is `done`, or during `petTail` with a held key.
  - Chain start times, with a pet and without:
    - Seat, `e`: `[1000, 1507, 1864, 2221]` both ways.
    - Seat, `w`: the same both ways.
    - Sofa, `n`: `[1000, 1507, 1864]` both ways.
    - 50 ms and 200 ms frames: the same both ways.
    - In attempt 1 the second step started at 1864 with a pet, against 1507 without one.
  - Worst per-frame jumps at 60 fps:
    - The owner moves 0.081 tile per frame, the same with and without a pet.
    - The pet moves at most 0.081 tile (seat) and 0.054 tile (sofa). That is never more than the owner moves, so the pet
      does not jump at the hand-over.
  - Why the hand-over is seamless:
    - At `ownEnd`, `petPos` is exactly `segs`, so `petTileAt` gives `path[len-2]`.
    - The old bridge (`path[len-2]` → `path[len-1]`) and the new walk's first pet segment (`petFrom` → new `path[0]`,
      which is the same tile) cover the same tiles at the same `segMs`.
    - Below a 357 ms frame gap `at` is `ownEnd`, so the positions match exactly.
    - Only a frame gap of 178 ms or more can round to the next bridge node, and that shift is at most half a tile. This is
      covered by Decision 10.
- [x] Issue 1 edge cases.
  - Key released during the bridge:
    - `release` clears `held`, so `chains` is false. The settle at `WalkLayer.tsx:226` no longer runs, and `settle` waits
      for the full `t0 + duration` (Q2 hold).
    - Repro, release at 1457 (before the owner's end): one walk only, ending standing at (5,2).
    - Repro, release at 1607: one chained step, then a stop.
  - Chain refused before `t0 + duration`:
    - `move.ts:287` returns the same `m`, and `ownMove.ts:290` (`next === motion`) makes that a no-op. The per-frame call
      during `petTail` therefore cannot loop or re-render.
    - Repro: a sofa step `s` to (6,4) with a 357 ms bridge and a blocked next step. `settle` at `ownEnd + 20` returns the
      same object; `settle` at the end returns rest stand (6,4) with `walk: null`.
  - Walk-out: `chains` requires `w.mode !== "out"`, so `ownEnd` is `end` and the walk-out still returns null only at
    `t0 + duration`. If the `WalkLayer` call ever fires on one, it gets `m` back, which is a no-op.
- [x] Issue 2, current-render rests.
  - Code:
    - `RoomMap.tsx:262-263`: a ref plus a stable `useCallback` getter.
    - `RoomMap.tsx:485`: the ref is assigned in render right after `list` is built.
    - Readers: `useWalks.ts` (layout effect), `ownMove.ts` and `remoteMove.ts` (`restsOf`).
  - It cannot loop: the getter has empty deps and is never an effect dependency that changes. Reading a ref sets no state.
    The value-keyed `petRests` state and its effect are unchanged from attempt 1, which was already shown not to loop.
  - Test: `ownMove.test.ts:488`. The synced `petRests` has only seat `a`; the getter returns rests that include `b`, and
    the move to `b` gets `petTo` equal to `fresh.b`. Without the getter, `rests[b]` would be missing and `petTo` undefined,
    so the test proves the same-commit case.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` is clean and the UI files import only lib. R4: the change stays within the rework
scope. R5: checks are green and the new logic has tests. R2, R3, R6 and R7 are not touched.

### Blockers from review agents
None. No review trigger path is changed.

### Nits (do not block)
- `RoomMap.tsx:485` assigns the ref during render. If React discards a concurrent render, the ref can briefly hold that
  render's rests. The next committed render overwrites it, and the result is at worst the attempt-1 staleness.
- `move.test.ts:715` chains 3 steps; attempt 1 asked for 4. The continuity test at `:749` adds the 0.5-tile allowance to
  the whole sequence, not only to the hand-over, so it is looser than its name says. The reviewer repro measured the real
  per-frame jump (at most the owner's own per-frame movement), so neither gap hides a defect.
- There is no explicit "never more than 1 tile behind" assertion across the chain. In the repro, the pet's worst
  per-frame movement never exceeds the owner's.

### Follow-ups (out of scope)
- Carry over from attempt 1: GAME-041.1 must keep the chain-timing tests (`move.test.ts:715`). impl-log already corrects
  the earlier claim.
- Ming verification after merge, from the plan:
  - A visual pass on the real check-in map in light and dark themes: own walk-in, free moves, arrow-key steps (hold a key
    from the seat and from a sofa), back to the seat and check-out.
  - A second account's pet following its character.
  - Reduced motion on a real device.
