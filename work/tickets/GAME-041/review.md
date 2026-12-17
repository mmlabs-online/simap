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
