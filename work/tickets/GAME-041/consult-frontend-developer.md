# Consult — frontend-developer — GAME-041 (2026-12-17)

GAME-041 consult (frontend-developer). Read-only. Evidence is from `/home/user/simap`, main plus the claim. I read the code, GAME-040 review, spec VIS-08 and OQ-251..254. I did not read PRE-07 or D78 text beyond the grep hits.

## Findings

**What GAME-040 left in place**
- Pets are `PetRest` objects: `RestAnchor` plus `tileX`, `tileY` and `dx` (`pet.ts:34-37`).
- `buildDrawList` computes `restOf` for every occupied seat with a pet, present or not (`placement.ts:748-769`). So a rest tile exists even for a seat whose owner is away.
- A rest pet is emitted only when `presence === "present"` (`placement.ts:798-805`). An away or vacant seat gets no pet.
- Rest pets are drawn by `petPainters` inside `layerPainters` (`depth.ts:85-117`, `160-162`). Frames are `<prefix>.sit.<d>` and `<prefix>.sleep` (`pet.ts:136-155`).
- `<prefix>.walk.<d>.<0..3>` frames already exist in the atlas (`keys.json:3905`). `petOps` has no walk variant yet.
- `walkFrame` (`walk.ts:230-277`) holds the progress maths inline: `pos = p * segments`, `i = min(floor(pos), segments-1)`, `f = pos - i`, with lead and tail transitions. `move.ts:92-100` repeats the same maths in `origin`.
- Re-route (`move.ts:76-117`, `build` at 120-148): the new walk's path is `[prefix, ...path]`, with `t0 = now - o.f * stepMs`. The owner is continuous at the tile boundary, and `walk.path[0]` is the tile just left.
- Chained arrow steps: `settle` calls `go(..., chain = true)` at the previous end time (`move.ts:254-265`). It builds a fresh one-tile walk with no prefix and `t0 = prev end`.
- `WalkLayer.draw` (`WalkLayer.tsx:156-218`) computes `frames` for presence walks, `mine` for the own motion and `theirs` for remote motions, then calls `layerPainters`. The rAF loop runs only while some walk is active (`:230-239`). The 125 ms timer runs only when no walk is active and `timerKey` changed (`:251-269`). `timerKey` includes `petFrameKey` (`:153-154`).
- `Motion` and `ActiveWalk` have no pet data. `Who` is `{seed, look, character}`. The pet prefix lives on `SeatView.pet`, keyed by seat, and `RestAnchor.memberId` equals `avatarSeed`.
- Presence walks (`ActiveWalk` in `walks`) carry `id = seed` but no `seatId`. `hideSeat` is set for in and move, and is null for out (`walk.ts:164-194`). So the destination or source seat is not recoverable from a walk-out.
- While an owner is away from the seat, the seat is drawn vacant, so its pet disappears. This is the first GAME-040 follow-up.

## Recommendations

### 1. Follow maths (lib, pure, in `src/lib/sprites/pet-follow.ts` or inside `pet.ts`)
- Extract a shared helper from `walkFrame` and `origin`, for example `walkProgress(walk, now) -> {phase: "lead"|"walk"|"tail"|"done", pos}`. Both call it. This is what the ticket calls the "shared progress helper".
- Add `petFrom?: Tile` to `ActiveWalk`, client-only and optional.
- The pet's extended path is `E = [petFrom, ...path]`. The pet is at progress `pos` on `E`, where `pos` is the owner's progress index on `path`. That is exactly one tile behind at the same speed, with no extra timer. During lead (stand-up) the pet stays at `petFrom`. During tail (sit-down) and after the end it sits at `path[n-1]`, which is the tile behind the owner's final tile.
- The pet's facing is `walkDir(E[i], E[i+1])`. Its walk frame is `floor(pos*4 + .5) % 4`, the same as the owner (`walk.ts:266`). `petOps` needs an optional walk pose and mirrors `w` from `e`, as for `sit`.
- Add one explicit settle leg for the end of a walk. The owner may end sitting at a chair whose rest tile is not `path[n-1]`. Options are a pet-only leg `path[n-1] -> restTile` of one segment (at most `STEP_MS`, run after `duration`), or a snap to the rest tile at `duration`. I recommend the leg only when the rest tile is adjacent (always true for `sideTiles`) and when the leg can be drawn without the walk. This is the "ends on its rest tile" criterion.
- Because the pet is drawn after the walk ends, the settle leg needs its own end time. Make it a client-only `petTail: {to: Tile, t0: number}` held by the layer, or fold it into the helper as a pet-only phase after `duration`. Either way it stays in lib and is unit-testable.

### 2. `petTileAt` and where it belongs
- Put `petTileAt(motion|walk, now): Tile` (fractional position plus facing, so "tile" is really `{x,y}` in tile units) in lib, next to the shared helper. `petTileAt` is the single source for the pet position, whether the owner walks, rests or has just re-routed.
- The `go` path in `move.ts` sets `petFrom` when it builds a walk. It must set it from `petTileAt(m, c.now)`, rounded to the pet's current tile (the tile it is leaving), not from the owner. Use `petFrom = the pet's last whole tile at now` and use the same `prefix` rule as `build` (`move.ts:128, 140`). If the pet is between two tiles, the new `petFrom` is the tile it is entering, with the pet's tile left prepended, mirroring `prefix`. This is what prevents a jump on re-route. The new `E` is `[petPrefix?, petFrom, ...path]` and `t0` already makes the owner's progress continuous.
- Chained arrow steps: `settle` chains from the old end time, so the new walk starts exactly where the old one ended, and the pet's `petFrom` must be the old walk's `path[n-1]` (the pet's end tile). Compute it with `petTileAt(prevWalk, prevEnd)` inside `settle`. It is the easy-to-miss case: a step is a single-segment walk, so the pet's extended path is `[old pet tile, owner's old tile? ...]`. A one-step chain makes the pet trail by exactly one segment. Add a test for N repeated steps with a monotonic, continuous pet position (sample every 16 ms, each delta at most one tile per `STEP_MS` of speed).
- `petFrom` is client-only. `Motion` stores it inside `walk`, so there is no new state outside `ActiveWalk`.

### 3. Walk-in and walk-out
- Walk-in (`planWalk` "in", `walk.ts:191-193`): `petFrom = path[0]` (the door). The owner starts at the door and the pet enters behind. Since the pet cannot be behind the first tile, use `petFrom = path[0]` and let it start together, or start the pet one step behind by delaying its start by one segment. The spec says "enters behind the owner", so I recommend a one-segment delay (hold at `path[0]` for `STEP_MS`, then follow with `E = [path[0], ...path]` and the pet one segment late, which is the same as `petFrom = path[0]`; the `E` offset gives the delay for free).
- Walk-out: the pet starts at its rest tile (from `restOf`) and the owner stands up from the chair. `petFrom = rest tile`, so `E = [restTile, ...path]`. The pet then trails exactly one segment behind from the first step and leaves through the door. Thread the seat id into `ActiveWalk` (new optional `petSeat?: string`) because walk-out has `hideSeat = null` and no seat reference (`walk.ts:194`). Without it the layer cannot find the rest tile.
- The pet must not vanish at the instant presence flips to away. Draw its rest pose until the walk starts (lead), then the walk.
- Move (seat to seat): `petFrom = the pet's rest tile at the old seat`. Compute it from the baseline views, not the new ones. The walk is built before the baseline moves, so thread the old rest tile in at `planWalk`.
- Own check-out walks from where the character is (`presenceMove`, `move.ts:370-386`): `petFrom = petTileAt(m, now)`.
- Pets of members away from their seat (follow-up 1): for a remote or own `Motion` at rest (`stand`/`sit`) draw the pet at rest: for a stand, the tile behind the owner's facing (spec "tile behind"); for a sit spot, the `sideTiles` rule around the spot with the same `isFree` and `taken` set. This is a lib function `restForMotion(...)`. It lives in `layerPainters` input or in `buildDrawList` (`placement.ts`) next to `restOf`. Prefer a `layerPainters` input `petOwners` built in WalkLayer, because `buildDrawList` only knows the static seats.
- Behind-tile rest at public sit spots (follow-up 2): apply the sit-spot rule in the same function, and use the same shared-tile ordering as `restTiles` (member id order) so every browser agrees.

### 4. Remote and presence walks (no new server data)
- Every input is already in the browser: `Motion.walk.path`, `t0`, `duration` (synced via the PRE-09 position stream), the seat views (`SeatView.pet`, `avatarSeed`) and `walkGrid`. The pet follows the same `ActiveWalk`, so remote needs no data.
- Remote re-route: `remoteMove.ts` derives walks from synced positions. It must also set `petFrom`. Create it from the previous motion's `petTileAt` at the instant the new walk starts. If the remote sync restarts a walk from a new position (a snapshot), the pet should snap, not jump visibly: when the new walk's `path[0]` is more than one tile from the pet, snap to `petFrom = path[0]`'s neighbour. Add a distance clamp.
- Presence walks (`walks` list) get `petSeat` and `petFrom` in `planWalk` as above.
- Pet lookup: `seed -> seatId -> SeatView.pet` through a map built once per layout (the layer should not scan on every frame).
- A walker with no pet (most members) must cost nothing: skip it when the prefix is empty.

### 5. Reduced motion
- Reduced motion: `startWalks` returns `NO_WALKS`, `presenceMove` returns the end state, and `go` returns without a walk (`move.ts:223`). So no walk exists to follow. The pet then shows the static `sit` frame at its rest tile and jumps with its owner (spec "Reduced motion"). Nothing extra is needed beyond the away-pet rest function, and that function must work in reduced mode (it draws `sit`, no `sleep`, no zzz). Add a test: with reduced on, no pet follow state is created.
- Check that `isAsleep` is off in reduced mode: `since` is still tracked in `WalkLayer`, but `idle` is off in reduced mode, so `pets` is `[]` (`idleOn`, `idle.ts:105`). The away-pet path must obey the same switch.

### 6. Performance (VIS-05 bar, `/dev/roommap-busy`)
- GAME-040 measured 2x "over 20 ms" at 5.8-8.6% vs 6.4-9.6% on main. This is a headless software-render baseline, so use the same method.
- Followers add at most one 16x16 sprite plus a shadow per walker (8 walkers). The rAF loop already runs during a walk, so there is no new timer. Add the pet walk frame to the existing frame, not a second loop.
- Keep the 8-walker cap: pets of the capped 8 plus the own character is 9 at most.
- `petFrameKey` (`idle.ts:90`) only matters at rest. While a walk runs, the rAF loop repaints at 60 fps, so the pet walk frame costs nothing extra. When all walks end, the rest pet enters the timer path again.
- Do not allocate per frame: build `E` once per walk, not in `draw`. Fix the `list.pets ?? []` nit (`RoomMap.tsx:642`, `BusyRoomDemo.tsx:151`) with a module constant, because new follow state makes `[pets]` effects fire more often.
- Add pets with walk frames to the busy fixture (`busy-fixture.ts`; GAME-040 already has `pets: true` at `BusyRoomDemo.tsx:33`), so the measurement covers 8 walking pets. Ming-visible AC4 evidence = the same table as GAME-040's review.

### 7. Testability
- Pure lib tests, no DOM: `walkProgress`, `petTileAt`, `petOps` walk frames, and `restForMotion`.
- AC1: sample a walk every N ms. The pet is always exactly one segment behind (distance along `E` equals one segment, minus the lead and tail). At the end it is on its rest tile.
- AC2: re-route at fractional progress, with several re-routes, and 10 chained arrow steps through `moveTo` and `settle`. Assert the maximum position delta between consecutive samples is at most the owner's speed (no jump).
- AC3: remote motion and presence walk tests, with `Who` having no pet and no new fetch (grep that the diff has no `fetch`/`apiFetch`, as GAME-040 did).
- AC4: reduced motion test, plus the busy-room measurement in the browser.
- Test the depth order: a following pet one tile behind is sorted by its own `baseY`, and sorts before the owner on a tie (`sortPainters` ranks pets first, `depth.ts:123`).

### 8. Split
- Recommend splitting. The ticket is M-L, and it mixes three separable parts. The parts that need new data flow (items 3, "pets of members away", and the public sit-spot rest) are different from the follow maths.
  - GAME-041a: lib maths (`walkProgress`, `petFrom`, `petTileAt`, walk frames in `petOps`), own walks only (`ownMove`, chained steps, re-route), walk-in and walk-out of the own character, reduced motion, tests. This is the risky no-jump core.
  - GAME-041b: presence walks (`planWalk`) and remote motions, pets of members away from the seat (`restForMotion`), behind-tile rest at public sit spots, and the busy-fixture measurement.
- 041a has no dependency on 041b. If Ming prefers one PR, keep it as one but build in that order, so a failing review stops at a coherent state.

## Risks
- Re-route and chain continuity are the main risk. `go`/`build` change `t0` and the path prefix; any pet state that does not follow the same prefix rule jumps. Mitigation: `petTileAt` is the only place that decides `petFrom`.
- Walk-out has no seat reference, so a pet cannot find its rest tile without a new field on `ActiveWalk` (`petSeat`). Missing it makes the pet vanish at check-out.
- Remote walks that restart from a synced snapshot may start the pet far from its tile. Clamp or snap, or the pet slides across the room.
- The pet's end leg to its rest tile may pass through furniture art or hide behind a desk (the accepted GAME-040 behaviour for south-facing `desk.single` seats). The pet then walks into a hidden spot at the end. This is accepted behaviour, not a new defect.
- Pets overlap characters and each other by spec, so no collision logic. Do not add any.
- `MAX_WALKERS = 8` caps presence walks only; own and remote walks are not capped (`walk.ts:25`, `:211`). A busy room with many remote walkers plus pets could exceed the measured load. Measure with 8 presence walkers plus own plus remote.
- No-jump tests that sample too coarsely hide jumps. Sample at 16 ms.

## Open questions (each with a suggested default)
1. Should the pet end the walk on `path[n-1]` and then take a short settle leg to its rest tile, or snap at the end? Default: one settle leg (at most one `STEP_MS`), snap only when it is not adjacent.
2. Walk-in: does the pet enter exactly one segment behind from the door, or appear at the door with the owner? Default: one segment behind (`E = [path[0], ...path]`).
3. Does the pet of an owner who stands still rest on the tile behind (spec) even when that tile is blocked? Default: use the `sideTiles`-style fallback (first free candidate behind, then overlap the owner's tile), so it never sits inside furniture.
4. Do pets of away members (remote at rest) rest by the spot rule, and do they sleep after 60 s? Default: yes to the spot rule, sleep only when sitting (spec "When the owner sits"), no `since` tracking while standing.
5. Split into 041a and 041b? Default: split as in item 8.
6. Should a pet whose walk frames are missing (uploaded pet, GAME-043, may lack `walk`) fall back to `sit.<d>` while moving? Default: yes, draw the `sit` frame while moving, and draw nothing if that is missing too (as GAME-040).
7. Timing of the settle leg when the owner sits at the seat of a pet that sleeps: does the sleep delay start at the end of the leg? Default: yes, `since` starts when the pet is drawn at rest (the existing `nextSince` behaviour), so no change.

Relevant files: `/home/user/simap/src/lib/sprites/walk.ts`, `/home/user/simap/src/lib/sprites/move.ts`, `/home/user/simap/src/lib/sprites/pet.ts`, `/home/user/simap/src/lib/sprites/depth.ts`, `/home/user/simap/src/lib/sprites/placement.ts`, `/home/user/simap/src/lib/sprites/idle.ts`, `/home/user/simap/src/ui/roomlayout/WalkLayer.tsx`, `/home/user/simap/src/ui/roomlayout/RoomMap.tsx`, `/home/user/simap/src/ui/roomlayout/remoteMove.ts`, `/home/user/simap/src/ui/roomlayout/ownMove.ts`, `/home/user/simap/src/app/dev/roommap-busy/BusyRoomDemo.tsx`, `/home/user/simap/docs/spec-v1.md` (VIS-08 at 2559-2578, OQ-251..254 at 4469-4486), `/home/user/simap/work/tickets/GAME-040/review.md`.
