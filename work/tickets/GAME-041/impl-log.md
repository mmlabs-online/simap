## Attempt 1 — 2026-12-17

Slice "Pet follows walkers" (own, remote and presence walks, walk-in/out, fades, reduced motion). Decision 1 split the ticket: the off-seat allocator, sofa/public-chair OQ-253 rests, off-seat sleep/zzz and the `list.pets ?? []` nit belong to GAME-041.1 and are not implemented.

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/walk.ts` | `Who.pet`; `ActiveWalk.petFrom/petTo/petTailMs`; `walkProgress` (shared by `walkFrame`, `origin`, the pet); `petBridge`, `petNode`; `seatRestTile`, `stampPet`; `present()` fills `who.pet`; `planWalk`/`startWalks` take `rests` |
| `src/lib/sprites/pet-follow.ts` (new) | `PetTile`, `PetRests`, `PetFrame`, `petRestTile`, `petTileAt`, `petFrame`, `petRestFrame` |
| `src/lib/sprites/move.ts` | `Ctx.pets`; `origin` uses `walkProgress`; `build` stamps pet fields (takes the destination motion); `fadeOut` gets `petFrom`; `presenceMove` passes `rests` |
| `src/lib/sprites/pet.ts` | export `OVERLAP_DX`; `PetPose`, `petPoseOps` |
| `src/lib/sprites/depth.ts` | `followPetPainter`; `layerPainters` takes `walk`, `own.motion`, `petGrid` and emits `petw:*` painters |
| `src/lib/sprites/placement.ts` | `seatPetRests` extracted; `DrawList.petRests` (only when a seat has a pet) |
| `src/lib/sprites/remote.ts` | `reconcile` forwards `c.pets` |
| `src/ui/roomlayout/WalkLayer.tsx` | `petGrid` prop; `walk`/`motion` passed to `layerPainters` |
| `src/ui/roomlayout/RoomMap.tsx` | `petRests` state fed by value from `list.petRests`; passed to `useWalks`, `useOwnSync`, `useRemoteSync`; `petGrid` |
| `src/ui/roomlayout/useWalks.ts` | `petRests` input to `startWalks` |
| `src/ui/roomlayout/ownMove.ts` | `whoOf.pet`; `OwnSync.petRests`; `ctx()` and `presence()` add `pets`; effect deps |
| `src/ui/roomlayout/remoteMove.ts` | `RemoteSync.petRests`; `ctx()`, `sync`, `presence` add `pets`; effect deps |
| `src/app/dev/roommap-busy/BusyRoomDemo.tsx` | walkers and own character get pets; `petGrid` (AC4 measurement) |
| 9 test files (walk, move, pet-follow (new), pet, depth, placement, remote, ownMove, remoteMove) | R5, the plan's test list |

### Tests added / changed
- `walk.test.ts` › walkProgress (4 cases: old boundaries, petTail boundaries, capped segMs, owner holds end pose); pet fields (who.pet from SeatView, planWalk in/out/move/no pet/no rest entry/fades, stampPet clamp, petBridge/petNode, startWalks reduced and rests).
- `pet-follow.test.ts` (new) › petFrame (one index behind at 16 ms sampling, uncapped and 4.3 s-capped; ends on rest tile x5; walk-in; walk-out; lead/tail/zero-length hold; frame and dir formula; fade; no pet), petRestTile, petRestFrame, petTileAt.
- `move.test.ts` › re-route mid-segment, three re-routes, 10 chained arrow steps, 200-walk seeded fuzz, clamp, petTailMs in duration and chained start, no pet unchanged, reduced, presenceMove out and move.
- `remote.test.ts` › carries pet fields, re-target continuous, unseen or no slot, no pet.
- `pet.test.ts` › petPoseOps (keys, mirror, `walk.w` override, sit fallback, empty, rounding and dx).
- `depth.test.ts` › presence walker painter and tie order, remote walking and standing, own standing, masking, reduced (no zzz), no prefix.
- `placement.test.ts` › `seatPetRests` equals the draw list's rests; `petRests` includes away seats; absent without pets.
- `ownMove.test.ts`, `remoteMove.test.ts` › `whoOf` pet, petRests stamped on own and remote walks.
- Mutation spot check: removing the `stampPet` clamp, or using node `i + 1` in `petTileAt`, fails the fuzz, clamp and re-route tests.
- No existing test needed an update; the placement and layout golden snapshots are unchanged.

### Checks (actual output summary)
- typecheck: exit 0 (`Types generated successfully`, tsc no errors).
- format:check: exit 0 (`All matched files use the correct format.`).
- check:layers: `check-layers: 2480 files, no violations`.
- test: `Test Files 979 passed | 1 skipped (980)`, `Tests 10276 passed | 7 skipped (10283)`.
- build: exit 0.
- Scope grep: no change under `src/server/**`, `src/app/api/**`, `src/lib/realtime/**`, `src/lib/presence/**`; no added `fetch`, `apiFetch`, `localStorage`, `sessionStorage`, `document.cookie`.

### AC4 measurement (`/dev/roommap-busy`)
`next dev`, Playwright headless Chromium, deviceScaleFactor 1, viewport 1600x1000. Readout read 5 times, 2 s apart, 13 s after clicking the zoom button. "Before" = temporary worktree of `origin/main` (74b4d96e, no `src` difference from the branch base), removed afterwards. "After" = this branch (8 walking pets, 1 standing own pet, resting seat pets). Run twice each, alternating. p50 16.7 ms in every sample.

| Build | Run | 1x "over 20 ms" (5 samples) | 1x p95 | 2x "over 20 ms" (5 samples) | 2x median | 2x p95 |
|---|---|---|---|---|---|---|
| main | 1 | 0.0 / 0.0 / 0.0 / 0.0 / 0.0% | 16.7-16.8 | 8.3 / 6.0 / 5.3 / 6.4 / 8.8% | 6.4% | 33.3 |
| branch | 1 | 0.0 / 0.0 / 0.0 / 0.0 / 0.0% | 16.7-16.8 | 9.1 / 6.6 / 7.1 / 6.5 / 5.9% | 6.6% | 33.3-33.4 |
| main | 2 | no 1x samples (read error, script) | n/a | 5.5 / 4.2 / 3.3 / 3.6 / 3.3% | 3.6% | 33.3 |
| branch | 2 | 0.0 / 0.0 / 0.0 / 0.0 / 0.0% | 16.7-16.8 | 3.5 / 2.4 / 4.4 / 5.3 / 5.8% | 4.4% | 33.3 |

Result: 1x over 20 ms is 0.0% in every branch sample; p50 16.7 ms at both zooms. The 2x median is not above the highest main sample of the same run (run 1: 6.6 vs 8.8 max; run 2: 4.4 vs 5.5 max). Note: the first main run-2 1x read failed in my script, and a very first warm-up run (window not settled) showed 0.2-1.7% at 1x on main too, so 1x is only meaningful once the 10 s window has settled. Screenshots (scratchpad): `/tmp/claude-0/s/925399088221/scratchpad/shot-before1-1x.png`, `shot-before1-2x.png`, `shot-after1-1x.png`, `shot-after1-2x.png`, `shot-before2-2x.png`, `shot-after2-1x.png`, `shot-after2-2x.png`, and the full-room view `full-after.png` (pets visible beside walkers and the standing own character).

### Out-of-plan files
None (every changed file is in the plan's list; `pet-follow.ts` and `pet-follow.test.ts` are the plan's new files).

### Deviations from the plan (all inside the planned files)
- `petRests` reaches `useWalks`/`useOwnSync`/`useRemoteSync` through a `useState` in `RoomMap` set by a layout effect keyed by `JSON.stringify(list.petRests)`, not a `useMemo`. Reason: `list` is built after those hooks (it depends on `walkHidden` from `useWalks`), so a memo of `list.petRests` cannot be passed to them without a TDZ error or a cycle. Cost: one extra render when the rest tiles change by value; a presence walk that starts in the very commit that also changes a seat's views or pet uses the previous rest tiles (the pet then ends on `path[len-2]`, the static layer takes over).
- `DrawList.petRests` is only present when a seat with a pet exists (an existing test requires `pets on, no pet` to equal the pets-off list).
- Extra exported helpers in `walk.ts` beyond the plan: `seatRestTile`, `stampPet` (one place for the clamp, bridge and duration used by `planWalk` and `build`). `petRestFrame` in `pet-follow.ts`. `followPetPainter` in `depth.ts` (the plan's `walkingPetPainter`; also draws standing pets).
- `WalkLayer` layout-effect deps now include `petGrid`.

### Follow-ups (noticed, not done)
- GAME-041.1 (Decision 1): the OQ-253 allocator for off-seat rests, sofa and public-chair rests, off-seat sleep and zzz, the `list.pets ?? []` nit.
- A pet resting at a standing owner that faces a blocked tile behind (for example a seat spot) overlaps the owner with the 8 px offset (Q7); a chained step from the seat therefore shows a one-tile bridge before the first step. Replaced by the allocator in GAME-041.1.
- In the commit that changes seat views and presence together, the first walk uses the previous rest tiles (see Deviations); a ref-fed getter would fix it if it shows up in review.
- The dev busy room's hand-built walks have no `petTo`; it measures walking pets only.

### Scope self-check
- Could the diff be smaller? No: each non-test change is required by a plan row; the tests are the plan's list.
- Diff size: src +1671 / -75 (non-test +523 / -71).

## Rework 1 — 2026-12-17

Fixes review attempt 1, Issue 1 and Issue 2 only.

### Files touched
- `src/lib/sprites/move.ts` (Issue 1): `settle` treats a walk with a held key (rest `stand`, not a walk-out) as finished at the owner's end `t0 + duration - petTailMs`. The chained step starts there (`max(ownEnd, now - STEP_MS)`) and its pet starts from `petTileAt(m, at, ...)` of the walk being left, passed as the new optional `Ctx.petFrom` that `build` uses instead of the rest tile. Without a held key, or when the chain is refused before `t0 + duration`, the walk is returned unchanged (Q2 end hold kept). Decision 10 allows up to a half-tile shift if the chain lands mid-bridge.
- `src/ui/roomlayout/WalkLayer.tsx` (Issue 1): calls `onOwnSettle` during the `petTail` phase when the own motion has a held key (`walkProgress(...).phase`), and keeps the loop running.
- `src/ui/roomlayout/RoomMap.tsx`, `useWalks.ts`, `ownMove.ts`, `remoteMove.ts` (Issue 2): `petRestsRef` is assigned right after `list` is computed; a stable `getPetRests` getter goes to `useWalks`, `useOwnSync` and `useRemoteSync`. The planners read `getPetRests?.() ?? petRests` when they plan (presence paths, sync reconcile). The value-keyed `petRests` state stays for the sync dependencies.
- Tests: `src/lib/sprites/move.test.ts`, `src/ui/roomlayout/ownMove.test.ts`.

### Tests added or changed
- `move.test.ts`: the old "chained step starts at t0 + duration" test now asserts the owner-end start, the Q2 hold without a held key, and `petFrom === petTileAt(...)`.
- `move.test.ts`: "the chained step t0 values are identical with and without a pet, from a seat / from a sofa".
- `move.test.ts`: "the pet position is continuous across the early chain (<= 16 ms bound; half-tile allowance only for the bridge hand-over)" (uses the file's `maxJump` 16 ms bound plus the 0.5 tile Decision 10 allowance).
- `ownMove.test.ts`: "a move planned in the same commit as the seat-view change gets the new seat's petTo (getPetRests)".

### Checks
- `pnpm format:check` exit 0, "All matched files use the correct format."
- `pnpm typecheck` exit 0.
- `pnpm check:layers` exit 0, "2480 files, no violations".
- `pnpm test` exit 0, "Tests 10280 passed | 7 skipped (10287)".
- `pnpm build` exit 0.
- Placement and layout goldens unchanged (no `.snap` file touched).

### Out-of-plan files
None.

### Follow-ups
- The earlier follow-up that said GAME-041.1 replaces the seat-exit overlap bridge is superseded: the held-key chain now ignores the bridge; GAME-041.1 should keep the chain-timing tests.

### Scope self-check
- Only Issue 1 and Issue 2 changed; nits left alone.
