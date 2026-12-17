## Attempt 1 — 2026-12-17

Implements the approved plan (batch 2026-12-17-3, defaults for Decisions 1-7).

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/pet.ts` | `restTiles` 4th arg `opts { reserved, order }`; without `opts` the output is identical |
| `src/lib/sprites/pet-follow.ts` | `PetOwner`, `offSeatRests`, `offSeatSleepers`, `NO_PET_RESTS`, `restingPets`; `petRestTile` / `petTileAt` take `owners`; `petRestFrame` takes the allocated `PetRest` |
| `src/lib/sprites/move.ts` | `Ctx.pets.owners`; passed at the four rest look-ups (`build` x2, `settle` chain, fade-out). `settle` logic is unchanged |
| `src/lib/sprites/depth.ts` | `layerPainters` input `offSeat`; a resting owner's pet uses it and draws nothing when that rest is already in `pets` (sofa pets are drawn by `petPainters`); fallback without `offSeat` goes through `offSeatRests` |
| `src/ui/roomlayout/WalkLayer.tsx` | optional prop `offSeat`, passed on, added to the draw layout-effect deps |
| `src/ui/roomlayout/RoomMap.tsx` | `restOwners`, ref + stable `getPetOwners`, value-keyed `offSeat` memo, `sleepers` memo, memoised `pets = restingPets(list?.pets, sleepers)` (the GAME-040 nit); `getPetOwners` to `useOwnSync` and `useRemoteSync` (not `useWalks`: presence walks are seat-to-seat) |
| `src/ui/roomlayout/ownMove.ts`, `remoteMove.ts` | `getPetOwners?` on the sync input; `restsOf` returns `pets: { rests, owners }` |
| `src/app/dev/roommap-busy/BusyRoomDemo.tsx` | memoised `pets`; 3 sofa sitters with pets as `remote` motions + `offSeat` (Decision 7); the two demo fixes under Deviations |
| tests: `pet.test.ts`, `pet-follow.test.ts`, `move.test.ts`, `depth.test.ts`, `ownMove.test.ts`, `remoteMove.test.ts` | R5, the plan's test list |

### Old expectations changed (the four the plan names; nothing else)
| Test | Old | New |
|---|---|---|
| `pet-follow.test.ts` "behind blocked or outside the room" (was l.268-271) | `stand(4,3,"s")` -> `{x:4,y:3,dx:8}`; `stand(8,1,"w")` -> `{x:8,y:1,dx:8}` (owner tile + OVERLAP_DX) | `{x:5,y:3,dx:0}` (left); `{x:8,y:2,dx:0}` (left); plus a boxed 3x3 grid: all blocked -> `{x:1,y:1,dx:OVERLAP_DX.s}` |
| `pet-follow.test.ts` "sit" (was l.273-279) | sofa spot (6,3) facing s -> `{x:6,y:3,dx:8}` | `{x:5,y:3,dx:0}` (left (7,3) is the other sofa spot, so right) |
| `pet-follow.test.ts` `petRestFrame` (was l.287-294) | `petRestFrame(m, grid)` | `petRestFrame(m, rest)` with `rest = offSeatRests([m], grid, rests)[seed]`; same assertions on x, y, pose; plus undefined rest -> null |
| `move.test.ts` "petTailMs is in duration ..." (was l.693-713) | `petTailMs` = `STEP_MS`; `duration` = lead + STEP_MS + tail + `STEP_MS` | `2 * STEP_MS` and lead + STEP_MS + tail + `2 * STEP_MS`; the `ownEnd`, chained `t0` and `petFrom` assertions are unchanged |

The chain-timing tests (`move.test.ts` "held-key chain is not slowed by the pet", both existing rows, and the continuity test) and the no-jump tests pass unchanged. No `.snap` and no `placement.ts` change (`git diff origin/main --stat -- '*.snap' src/lib/sprites/placement.ts` is empty).

### Tests added
- `pet.test.ts`: restTiles options (equal without opts; reserved skipped, all reserved -> overlap; `order` replaces `sideTiles`, member-id order still decides); sleep keys (sofa vs seat key restart the timer).
- `pet-follow.test.ts`: offSeatRests (4 facings behind/left/right/overlap; seat tiles reserved and not mutated; overlap seat rest reserves nothing; lower id wins and shuffled input is the same; owner tiles taken; seeded fuzz, 200 sets; sofa ends, sofa middle overlap, 1-deep sofa behind, public chair facing e; ignored owners; keys); `petRestTile` with owners; offSeatSleepers; restingPets; sleep timeline (59 999 / 60 000 ms, stand-up, sit again).
- `move.test.ts`: reserved behind tile -> left tile, 2-step bridge; `petTo` from `Ctx.pets.owners`; sit destination `petTo`; continuity across a chain with a 2-step bridge; third `it.each` row "standing past a reserved behind tile" (t0 identical with and without a pet, tails include `2 * STEP_MS`).
- `depth.test.ts` "off-seat rests (GAME-041.1)": standing pet at `offSeat[seed]`; sofa pet drawn once as `pet:spot:x,y`; sleep + `zzz:spot:x,y` after 60 s, sit before; walking owner drops the `pet:spot:` painter; standing pet never sleeps even with a 70 s old `since`; reduced (no `pets`) static sit, no zzz.
- `ownMove.test.ts` / `remoteMove.test.ts`: `getPetOwners` wiring.

### Checks (actual output summary)
- format:check: exit 0, "All matched files use the correct format."
- typecheck: exit 0.
- check:layers: exit 0, "check-layers: 2481 files, no violations".
- test: exit 0, "Test Files 980 passed | 1 skipped (981); Tests 10316 passed | 7 skipped (10323)".
- build: exit 0, "Compiled successfully".
- Scope greps: no change under `src/server/**`, `src/app/api/**`, `src/lib/realtime/**`, `src/lib/presence/**`; no added `fetch`, `apiFetch`, `localStorage`, `sessionStorage`, `document.cookie`.

### AC3 measurement (`/dev/roommap-busy`)
Method as in the plan: `next dev`, Playwright Chromium headless, deviceScaleFactor 1, viewport 1600x1000, zoom click, 14 s settle (+4 s load), then 5 readouts 2 s apart at 1x and at 2x (each zoom in a fresh page). "main" = a temporary worktree of origin/main (fa14a1b1, removed afterwards). Dev servers stopped afterwards. Raw output: `/tmp/claude-0/s/925399088221/scratchpad/ac3/run1/*.json`; earlier runs in `/tmp/claude-0/s/925399088221/scratchpad/ac3/as-is/`.

**Finding (pre-existing, on origin/main).** The busy demo's `onDone` replaces `walks` with a new non-empty list, so `WalkLayer`'s rAF loop (keyed on "walking", which stays true) is never restarted: after the first 8 walks end (about 4 s) nothing is drawn any more. I confirmed it with draw counters: on main and on the branch, draws stop at about 4 s. So the GAME-040 and GAME-041 busy readings, and my first runs below ("as-is"), measure an idle canvas; sleeping sofa pets could not show. I fixed the demo (empty commit, then the next walks 50 ms later, so the loop restarts) and the one-node-path crash that then showed up often (`walkDir` of `path ?? [pick()]`). For a fair "before" I applied the same two demo fixes to the temporary main worktree ("main+fix"). Both are in `BusyRoomDemo.tsx`, dev page only.

Table (the 5 samples of "over 20 ms" are in order; p95 is the range over the 5 samples; "2x median" is the readout's p50, 5 samples):

| Build | Run | 1x "over 20 ms" | 1x p95 | 2x "over 20 ms" | 2x median | 2x p95 |
|---|---|---|---|---|---|---|
| main+fix | 1 | 0.0 / 0.0 / 0.0 / 0.0 / 0.0% | 16.7 | 92.1 / 93.1 / 94.5 / 93.0 / 92.5% | 33.3 | 50.0-50.1 |
| branch | 1 | 0.0 / 0.0 / 0.0 / 0.0 / 0.0% | 16.8 | 74.1 / 71.2 / 72.5 / 77.9 / 80.4% | 33.3 | 33.4-50.0 |
| main+fix | 2 | 0.0 / 0.0 / 0.0 / 0.0 / 0.0% | 16.7-16.8 | 91.4 / 86.0 / 86.7 / 91.6 / 91.9% | 33.3 | 50.0 |
| branch | 2 (awake, 14 s) | 0.0 / 0.0 / 0.0 / 0.0 / 0.0% | 16.7 | 98.5 / 98.9 / 98.5 / 98.5 / 96.8% | 33.3-33.4 | 50.0 |
| branch | 3 (asleep, 79 s after load) | 0.0 / 0.0 / 0.0 / 0.0 / 0.0% | 16.8 | 95.1 / 96.8 / 98.2 / 98.1 / 94.5% | 33.3-33.4 | 50.0-50.1 |
| main as-is (idle canvas after 4 s) | 1 | 0.0 / 0.0 / 0.0 / 0.0 / 0.0% | 16.7 | 4.9 / 3.8 / 4.5 / 5.5 / 5.5% | 16.7 | 16.8-33.3 |
| branch as-is demo walk loop (idle canvas, with sitters) | 1 | 0.0 / 0.0 / 0.0 / 0.0 / 0.0% | 16.7-16.8 | 1.2 / 1.3 / 1.9 / 2.4 / 2.0% | 16.7 | 16.8 |
| main as-is | 2 | 0.2 / 0.0 / 0.0 / 0.0 / 0.0% | 16.7 | 7.6 / 6.2 / 5.3 / 4.9 / 4.5% | 16.7 | 16.8-33.3 |
| branch as-is | 2 | 0.0 / 0.0 / 0.0 / 0.0 / 0.0% | 16.7-16.8 | 6.9 / 6.2 / 5.8 / 5.4 / 6.2% | 16.7 | 33.3 |

Result against the plan's pass rule:
- 1x "over 20 ms" is 0.0% in every settled branch sample, awake and asleep: pass. p50 16.7 ms at 1x everywhere: pass.
- 2x with the busy room really animating (main+fix and branch): the median is 33.3 ms on both builds (headless software rendering of a 2x canvas, about 30 fps), so "p50 16.7 ms at 2x" cannot hold even on main; this is the baseline, not a regression. The branch 2x median (33.3 / 33.3-33.4) is not above the main+fix 2x median (33.3). "Over 20 ms" at 2x is noisy (branch 71-80% in run 1, 97-99% in run 2; main+fix 86-95%); the two builds overlap, so I see no measurable cost from the allocator or the sleeping pets.
- With the idle canvas (as-is demo), 2x p50 is 16.7 ms on both builds.
- Please re-check in review.md (the plan says so). A 2x run on a real GPU browser is the check I cannot do here.

Screenshots (scratchpad): sofa row, pets awake: `/tmp/claude-0/s/925399088221/scratchpad/ac3/run1/sofa-branch2-2x.png` (full view `/tmp/claude-0/s/925399088221/scratchpad/ac3/run1/shot-branch2-2x.png`, `/tmp/claude-0/s/925399088221/scratchpad/ac3/run1/shot-branch2-1x.png`); pets asleep with zzz: `/tmp/claude-0/s/925399088221/scratchpad/ac3/run1/sofa-asleep-2x.png` (full view `/tmp/claude-0/s/925399088221/scratchpad/ac3/run1/shot-asleep-2x.png`, `/tmp/claude-0/s/925399088221/scratchpad/ac3/run1/shot-asleep-1x.png`).

### Out-of-plan files
None.

### Deviations (all inside planned files)
- `BusyRoomDemo.tsx`: besides the planned pets / sitters, two dev-page fixes needed to make the measurement meaningful: (1) `onDone` clears the walks and sets the next ones 50 ms later so the layer's frame loop restarts; (2) a route-less walker stays on a two-node walk (`[stay, stay]`) instead of the one-node `[pick()]` that throws in `walkDir`. Both are pre-existing demo bugs.
- Three sofa sitters use the first three entries of `grid.sitSpots` (not one spot per sofa), so two of them share the first sofa.
- `depth.ts` without `offSeat` falls back to `offSeatRests([rest], petGrid)` (one-owner allocation), so the GAME-041 depth tests still pass unchanged.
- `useWalks` does not get `getPetOwners` (plan step 5: presence walks are seat-to-seat).

### Follow-ups (noticed, not done)
- `WalkLayer`: the rAF loop is keyed on `walking` (a boolean) only; a caller that swaps one non-empty `walks` list for another never restarts it (hit by the busy demo). The real map is fine (a walk list empties between presence walks), but adding `walks` to the deps would make it robust.
- A 2x busy-room run on a real GPU browser (software rendering gives a 33 ms median at 2x on main too).
- Unchanged from the plan: OQ-253 revision for tiles covered by furniture art (desk, 1-deep sofa); hide the zzz of a fully hidden pet; `petFrameKey` repaint for sleeping pets with missing frames; busy-fixture member id order.

### Scope self-check
- Could the diff be smaller? No: every non-test change maps to a plan row; the demo fixes are the minimum to measure sleep.
- Diff size (src): +810 / -70 lines (non-test about +230 / -57), 15 files.
