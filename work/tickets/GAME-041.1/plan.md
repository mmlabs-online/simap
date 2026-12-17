Status: READY

# Plan — GAME-041.1: Pets at rest away from the seat

Split from GAME-041 at planning (batch 2026-12-17-2, Decision 1). GAME-041 is merged: pets follow every walk, and an
off-seat owner's pet rests on an interim tile (standing: the tile behind, else an overlap; sitting on a sofa or public
chair: always an overlap, never asleep). This ticket replaces that interim rule with the deterministic OQ-253 allocator
and adds off-seat sleep. Batch `2026-12-17-3`, together with GAME-042 (independent, built after this one).

## Scope summary
Ticket `work/tickets/GAME-041.1/ticket.md` › Scope:
> - Phase-2 rest allocator: seat rest tiles reserved first (GAME-040 rule unchanged), then off-seat rests of own and remote motions in member-id order (optional `reserved` set on `restTiles`).
> - Standing owner: behind, then the side tiles, then overlap the owner's tile (8 px).
> - Sofa and public chair spots: literal OQ-253 (left, right, behind, else overlap), as Ming kept it for GAME-040.
> - Off-seat sleep after 60 s and zzz, with their own timer keys (moving between a sofa and a seat restarts the timer); standing pets never sleep.
> - Reduced motion: static `sit` frame at those rests, no sleep or zzz.
> - GAME-040 nit: memoise the `pets` input (`list.pets ?? []` in `RoomMap.tsx` and `BusyRoomDemo.tsx`).

Out of scope (ticket): revising OQ-253 for tiles covered by furniture art; server-shared pet positions (§10).

Spec `docs/spec-v1.md` VIS-08 *Resting* (2565-2569):
> When the owner stands still, the pet sits on the tile behind them. When the owner sits (own seat, a public chair or sofa sit spot), the pet sits on a free tile beside the chair, or overlaps the chair's tile when none is free (rule: OQ-253). If the owner stays seated for a while (delay: OQ-254) the pet plays `sleep` with a code-drawn "zzz" overlay (VIS-01 overlays); it wakes when the owner stands.

VIS-08 *Following* (2564): "Pets do not block anyone and may overlap characters and each other." VIS-08 *Drawing*
(2572-2574): "a busy room stays within the VIS-05 bar (8 walkers, their pets and ambient animation), pet frames tick
with the ambient clock (8 fps or less) and stop while the tab is hidden." VIS-08 *Reduced motion* (2575-2576): "The pet
shows its static `sit` frame at its resting tile and jumps with its owner; no walk or sleep animation and no "zzz"."

OQ-253 (4477-4482): "candidate tiles in order — left of the chair, right of the chair (as seen from the chair's facing),
then behind the chair; the first that is a PRE-09 free tile (in the room, not blocked, not a desk, chair or standing
spot) and not already taken by another pet wins. Taken is decided the same way in every browser: pets are placed in
member id order. When none is free, the pet overlaps the chair's tile, drawn at the character's feet offset 8 px to the
side away from the desk. At a public chair or sofa sit spot the same order applies around the spot." Kept literal by
Ming on 2026-12-17 ("Giữ luật cũ", `work/tickets/GAME-040/review.md:79-84`).

OQ-254 (4483-4486): "the pet falls asleep ("zzz") after its owner has been seated without moving for 60 seconds, timed
in each browser from when that browser drew the owner seated (a reload restarts the timer; no server time)."

`work/decisions.md` has no entry for GAME-041 / OQ-253 / OQ-254 beyond the spec text.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Off-seat rest tiles are deterministic and never shift a seat pet; two pets never claim the same tile (unit tests). | `pnpm test`: `pet.test.ts` › restTiles `reserved` / `order` cases; `pet-follow.test.ts` › describe "offSeatRests" (member-id order, shuffled input gives the same result, seat rest tiles reserved, owner tiles taken, no two pets on one tile (seeded fuzz), standing order behind → left → right → overlap, sofa end and middle spots, public chair, 1-deep sofa "behind"); `petRestTile` with `owners`. Golden: `git diff --stat origin/main...HEAD -- '*.snap'` is empty and `placement.ts` is not in the diff (phase 1 is untouched). |
| 2 | A pet beside a sofa or public chair sleeps after 60 s and wakes when the owner stands; a standing owner's pet never sleeps (tests). | `pnpm test`: `pet-follow.test.ts` › "offSeatSleepers"; `pet.test.ts` › "nextSince: sofa key and seat key are distinct, so sofa → seat restarts the timer"; `depth.test.ts` › describe "off-seat rests (GAME-041.1)" (sleeping sofa pet draws `sleep` + `zzz:spot:x,y` after 60 s, awake before; once the owner walks the `pet:spot:` painter is gone and the walking pet is drawn; a standing owner's pet is a static `sit` with no zzz even with a 70 s old start time). Held-key chains: `move.test.ts` › "held-key chain is not slowed by the pet" (existing cases unchanged plus the new reserved-behind case). |
| 3 | Reduced motion: static sit pet, no zzz; performance within the VIS-05 bar. | `pnpm test`: `pet-follow.test.ts` › "restingPets: idle off (seat pets undefined) returns the shared empty list and drops sleepers"; `depth.test.ts` › "reduced (no pets input): a sofa owner's pet is the static sit frame on its OQ-253 tile; no zzz". Browser: the AC3 measurement below, with the table in `impl-log.md` and re-checked in `review.md`. |

**AC3 measurement (same method as GAME-040 review attempt 1 and GAME-041 impl-log).** `next dev`, Playwright Chromium
headless, deviceScaleFactor 1, viewport 1600x1000, page `/dev/roommap-busy`. Click the zoom button, wait for the 10 s
window to settle (at least 13 s), then read `[data-testid=frame-readout]` 5 times, 2 s apart, at 1x and at 2x. "Before" =
a temporary worktree of `origin/main` (removed afterwards); "after" = this branch, where the busy room also has 3 sofa
sitters with pets (Decision 7). Run each build twice, alternating (main, branch, main, branch). Take a third "after"
reading more than 70 s after load, so the sofa pets are asleep with zzz. Table columns: build, run, 1x "over 20 ms"
(5 samples), 1x p95, 2x "over 20 ms" (5 samples), 2x median, 2x p95. Pass: 1x "over 20 ms" is 0.0% in every settled
branch sample; p50 16.7 ms at both zooms; the branch 2x median is not above the highest `main` 2x sample of the same run
(2x is the headless software-render baseline). Save screenshots in the scratchpad (one 2x view of the sofa row with the
pets awake and one asleep) and list their absolute paths.

## Ming verification after merge
- Real check-in map, light and dark themes (D138): sit on a sofa with a pet and wait 60 s (zzz appears); stand up (the
  pet wakes and follows); sit on a public chair; stand still in the room next to a desk whose pet rests behind you (your
  pet takes a side tile); hold an arrow key from a sofa and from the seat (no pause between steps).
- Two accounts in two browsers: both browsers show each off-seat pet on the same tile.
- Reduced motion on a real device: sofa pet shows the static `sit` frame, no zzz.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/pet.ts` | `restTiles` (l.72-106) gets optional 4th arg `opts?: { reserved?: ReadonlySet<string>; order?: (a: RestAnchor) => readonly { dx: number; dy: number }[] }`: a `reserved` tile (`"x,y"`) is skipped like a taken one; `order` replaces `sideTiles(a.dir)` per anchor. Without `opts` the output is identical. | Phase-2 allocator (R-f), "optional `reserved` set on `restTiles`" | no |
| `src/lib/sprites/pet-follow.ts` | New `PetOwner` type (`Pick<Motion, "who" \| "rest">`); new `offSeatRests(owners, grid, rests)`; new `offSeatSleepers(motions, offSeat)`; new `restingPets(seatPets, sleepers)` and `NO_PET_RESTS`; `petRestTile` (l.24-43) gets optional `owners` and uses the allocator for `stand` / `sit`; `petTileAt` (l.58-75) passes `owners` through; `petRestFrame` (l.45-52) takes the allocated `PetRest` instead of computing it | One pure source for off-seat rest tiles (drawing and `petTo` stamping agree) | no |
| `src/lib/sprites/move.ts` | `Ctx.pets` (l.45-46) becomes `{ rests: PetRests; owners?: readonly PetOwner[] }`; pass `c.pets?.owners` at the four rest look-ups: `build` l.159-160, `settle` l.283, `presenceMove` fade-out l.401 | `petTo` and `petFrom` match the allocated tile | no |
| `src/lib/sprites/depth.ts` | `layerPainters` input (l.161-186) gets optional `offSeat?: Readonly<Record<string, PetRest>>`; `follow` (l.200-213): a resting owner's pet uses `offSeat[who.seed]`, and draws nothing when that rest is already in `o.pets` (a sleeping-capable sofa/chair pet, painted by `petPainters`); without `offSeat` it keeps today's fallback through `petRestTile` | Draw the allocated tile; no double draw of sofa pets | no |
| `src/ui/roomlayout/WalkLayer.tsx` | New optional prop `offSeat` (props l.39-42, `latest` l.100-145), passed to `layerPainters` (l.181-203), added to the draw layout-effect deps (l.241) | Painter input | no |
| `src/ui/roomlayout/RoomMap.tsx` | After `remoteList` (l.278): `restOwners` (own + remote motions with a pet and a `stand`/`sit` rest), a ref plus stable `getPetOwners` getter (like `getPetRests`, l.262-263); `offSeat` memo keyed by value (owners' seed, pet, rest + `petRests` + `grid`); `sleepers` memo (`offSeatSleepers`); `pets` memo `restingPets(list?.pets, sleepers)` replacing `list.pets ?? []` (l.671); pass `getPetOwners` to `useOwnSync` (l.303-315) and `useRemoteSync` (l.324-335); `offSeat` to `WalkLayer` | Feed the allocator to the planners and the painter; sleep keys; the nit | no |
| `src/ui/roomlayout/ownMove.ts` | `OwnSync.getPetOwners?` (l.50-53); `restsOf` (l.35-38) returns `{ pets: { rests: rests ?? {}, owners } }` when rests or owners exist | Own walks stamp the allocated `petTo` | no |
| `src/ui/roomlayout/remoteMove.ts` | `RemoteSync.getPetOwners?` (l.31-34); `restsOf` (l.37-40) as in ownMove | Remote walks stamp the allocated `petTo` | no |
| `src/app/dev/roommap-busy/BusyRoomDemo.tsx` | `pets={list.pets ?? []}` (l.152) → memoised `restingPets(list?.pets, sleepers)`; 3 sofa sitters with pets as `remote` motions at rest on `grid.sitSpots` of the first sofas; `offSeat = offSeatRests([own, ...sitters], grid, list.petRests)` passed to `WalkLayer` | The nit (ticket scope) and the AC3 measurement covers off-seat and sleeping pets (Decision 7) | no |
| `src/lib/sprites/pet.test.ts` | New cases (below) | R5 | no |
| `src/lib/sprites/pet-follow.test.ts` | New cases; update the GAME-041 interim expectations (below) | R5 | no |
| `src/lib/sprites/move.test.ts` | New cases; update the one interim expectation (below); the chain-timing cases stay | R5 | no |
| `src/lib/sprites/depth.test.ts` | New cases (below) | R5 | no |
| `src/ui/roomlayout/ownMove.test.ts` | New case (below) | R5 | no |
| `src/ui/roomlayout/remoteMove.test.ts` | New case (below) | R5 | no |

No High path is touched: none of these files matches `.claude/loop.config.md` › High paths (no migration, no
server/auth/config, no deploy file). `src/lib/sprites/placement.ts`, `walk.ts`, `remote.ts` (it already forwards
`c.pets` whole, l.84) and `idle.ts` do not change. `src/lib/sprites/__snapshots__/*.snap` must not change.

Existing tests whose expected values encode the GAME-041 interim rule (Q7) and must be updated to the allocator's tile,
each recorded in impl-log with the old and new value:
- `pet-follow.test.ts:268-271` "behind blocked or outside the room: owner tile + OVERLAP_DX" → becomes "behind blocked:
  the left, then the right tile; all three blocked: overlap".
- `pet-follow.test.ts:273-279` "sit: spot tile + OVERLAP_DX" → sofa spot (6,3) facing s now gets (5,3) (left (7,3) is the
  other sofa spot, so right).
- `pet-follow.test.ts:287-294` `petRestFrame` call shape (new signature).
- `move.test.ts:693-713` "petTailMs is in duration …": stepping south off seat `a` now ends on a side tile, so
  `petTailMs` may be `2 * STEP_MS` instead of `STEP_MS`; the assertions on `ownEnd`, the chained `t0` and `petFrom` keep
  their meaning.
No other existing assertion may change. In particular `move.test.ts:715-771` (chained step `t0` values identical with
and without a pet, from the seat and from a sofa; continuity across the early chain) and `move.test.ts:573-691`
(re-routes, 10 chained arrow steps, 200-walk fuzz, clamp) must pass unchanged.

## Data model / migration
None. Client-only, in memory; nothing stored or sent (D78, OQ-254 "no server time").

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `pet.test.ts` › restTiles › "without opts the result equals today's for every existing case" (reuse the existing fixtures through a helper) | phase 1 unchanged |
| `pet.test.ts` › restTiles › "a reserved tile is skipped like a taken one; all candidates reserved: overlap" | AC1 |
| `pet.test.ts` › restTiles › "order replaces sideTiles per anchor; member-id order still decides a shared candidate" | AC1 |
| `pet.test.ts` › nextSince › "sofa key `spot:6,3\|m1` and seat key `a\|m1` are distinct: moving sofa → seat restarts the timer" | AC2, sleep keys |
| `pet-follow.test.ts` › offSeatRests › "standing: behind first; behind blocked → left; left blocked → right; all blocked → owner tile + OVERLAP_DX[dir]" (4 facings) | AC1, stand order |
| `pet-follow.test.ts` › offSeatRests › "seat rest tiles are reserved: a standing owner whose behind tile is a seat pet's tile gets the left tile; the seat rests object is not mutated" | AC1 (never shifts a seat pet) |
| `pet-follow.test.ts` › offSeatRests › "an overlap seat rest (dx ≠ 0) reserves nothing" | AC1 |
| `pet-follow.test.ts` › offSeatRests › "two owners whose first candidate is the same tile: the lower member id wins, the other takes its next candidate; shuffled owner order gives the same result" | AC1 (determinism) |
| `pet-follow.test.ts` › offSeatRests › "owner tiles count as taken: a pet never sits on another off-seat owner's tile" | AC1 |
| `pet-follow.test.ts` › offSeatRests › "no two non-overlap pets share a tile, and none is on a reserved tile (seeded fuzz: 200 random sets of 1-8 owners and seat rests)" | AC1 |
| `pet-follow.test.ts` › offSeatRests › "sofa end spots: (6,3) → (5,3), (7,3) → (8,3)" (s facing: left = +x) | AC1, sofa end |
| `pet-follow.test.ts` › offSeatRests › "sofa middle spot (spots on both sides, wall behind): overlap with OVERLAP_DX.s" (two sofas side by side plus a blocking row above) | AC1, sofa middle |
| `pet-follow.test.ts` › offSeatRests › "1-deep sofa with a free tile behind: an inner spot takes the behind tile (literal OQ-253)" | Decision 5 |
| `pet-follow.test.ts` › offSeatRests › "public chair facing e: left = north tile, then south, then west (behind)" | AC1, public chair |
| `pet-follow.test.ts` › offSeatRests › "owners at the seat, or without a pet, are ignored; no owners: {}" | empty input |
| `pet-follow.test.ts` › offSeatRests › "keys: sit → seatId `spot:x,y`, stand → `stand:x,y`; memberId = who.seed; prefix = who.pet" | sleep keys |
| `pet-follow.test.ts` › petRestTile › "with owners: equals offSeatRests(owners with m replacing its own entry)[seed]; seat rest unchanged" | stamping = drawing |
| `pet-follow.test.ts` › offSeatSleepers › "only sit rests with walk === null; a standing owner, a walking owner and a seat rest give none" | AC2 (wakes, stand never sleeps) |
| `pet-follow.test.ts` › restingPets › "idle off (seat pets undefined) returns NO_PET_RESTS and drops sleepers; no seat pets and no sleepers returns NO_PET_RESTS; otherwise seat pets then sleepers" | AC3 reduced, nit |
| `pet-follow.test.ts` › "sleep timeline: sit at t → keys from offSeatSleepers → nextSince; isAsleep false at t + 59 999, true at t + 60 000; owner stands (walk set) → key dropped → awake; sits again → timer restarts" | AC2 |
| `move.test.ts` › "a step whose behind tile is a reserved seat pet tile: petTo is the left tile, bridge 2 steps (petTailMs = 2 × segMs)" | warning: 2-step bridge |
| `move.test.ts` › describe "held-key chain is not slowed by the pet" › add a third `it.each` row: "standing past a reserved behind tile" (4 chained steps) — t0 values identical with and without a pet, `tails` includes `2 * STEP_MS` | warning: no stall |
| `move.test.ts` › "continuity across a chain whose first step has a 2-step bridge (16 ms samples; 0.5 tile allowance only at the hand-over sample)" | no-jump kept |
| `move.test.ts` › "build stamps petTo from Ctx.pets.owners: another owner (lower id) holds the behind tile → petTo = next candidate" | stamping = drawing |
| `move.test.ts` › "a sit destination: petTo is the OQ-253 tile around the spot (not the overlap)" | AC1 |
| `depth.test.ts` › off-seat rests › "a resting remote standing owner's pet is drawn at offSeat[seed]" | drawing |
| `depth.test.ts` › off-seat rests › "a sofa rest that is in `pets`: drawn once, as `pet:spot:x,y` (no `petw:` painter for it)" | no double draw |
| `depth.test.ts` › off-seat rests › "sofa pet with since older than 60 s: `sleep` frame plus `zzz:spot:x,y`; with a fresh since: `sit`, no zzz" | AC2 |
| `depth.test.ts` › off-seat rests › "standing owner's pet: static `sit`, no zzz, even when `since` holds a 70 s old time for its key" | AC2 (stand never sleeps) |
| `depth.test.ts` › off-seat rests › "reduced (no pets input): a sofa owner's pet is the static sit frame on its OQ-253 tile; no zzz" | AC3 |
| `ownMove.test.ts` › "getPetOwners reaches the ctx: a goto whose behind tile is another owner's pet tile stamps the next candidate as petTo" | wiring |
| `remoteMove.test.ts` › "sync with getPetOwners: a remote walk to a sofa spot gets petTo = the OQ-253 tile" | wiring |

## Approach
1. **`restTiles` options (pet.ts).** Add `opts?: { reserved?; order? }`. In the candidate loop use
   `(opts?.order ?? ((a) => sideTiles(a.dir)))(a)` and skip a candidate when `opts?.reserved?.has(key)`. The `taken`
   seed (anchors' own tiles), member-id sort and overlap fallback stay as they are.
2. **Allocator (pet-follow.ts).** `offSeatRests(owners, grid, rests)`:
   - keep owners with `who.pet` and `rest.kind` `stand` or `sit`;
   - `reserved` = `"tileX,tileY"` of every seat rest in `rests` with `dx === 0` (phase 1, every occupied seat with a pet,
     present or not, so a check-in never moves an off-seat pet either);
   - anchors: `seatId` = the owner's seed (unique, internal), `memberId` = seed, `x`/`y`/`dir` = the rest tile and facing;
   - `order`: `sit` → `sideTiles(dir)` (literal OQ-253: left, right, behind); `stand` → `[sideTiles(dir)[2],
     sideTiles(dir)[0], sideTiles(dir)[1]]` (behind, left, right);
   - `isFree` = `grid.free[y * w + x] === 1` (the same test as `seatPetRests`, `placement.ts:119`);
   - output keyed by seed: a `PetRest` with `seatId` = `spot:x,y` (sit) or `stand:x,y` (stand), `prefix` = `who.pet`,
     the anchor and the chosen `tileX`/`tileY`/`dx`.
   Inputs are destinations (`Motion.rest`), never walk state, so every browser agrees whatever its timing (R-f).
   `petRestTile(m, grid, rests, owners?)`: seat as today; otherwise
   `offSeatRests([...(owners ?? []).filter((o) => o.who.seed !== m.who.seed), m], grid, rests)[m.who.seed]`.
   `petTileAt(..., owners?)` passes it on. `petRestFrame(m, rest: PetRest | undefined)` formats the static `sit` frame.
   `offSeatSleepers(motions, offSeat)`: the `offSeat` entries of motions with `rest.kind === "sit"` and `walk === null`.
   `restingPets(seatPets, sleepers)`: `NO_PET_RESTS` (module constant) when `seatPets` is undefined (idle off: reduced
   motion or idle failure) or both are empty, else `[...seatPets, ...sleepers]`.
3. **Stamping (move.ts).** Every rest look-up passes `c.pets?.owners`: the walk's `petTo` (`build`) and `petFrom`
   (`build`, `settle` chain, fade-out) then equal the tile the painter draws. `settle` is not changed: a held-key chain
   still starts at the owner's end (`t0 + duration - petTailMs`, `move.ts:276-284`), so a 2-step bridge to a side tile
   never stalls the owner; without a held key the owner holds the end pose during the bridge (approved Q2).
4. **Drawing (depth.ts, WalkLayer.tsx).** `follow` for a resting owner: `r = o.offSeat?.[who.seed]`; if `r` and
   `o.pets` holds `r.seatId`/`r.memberId`, return (petPainters draws it, awake or asleep, with `zzz:spot:x,y`); if `r`,
   draw `petRestFrame(m, r)`; without `offSeat`, today's fallback. Walking pets are unchanged. Painter ids: sleepers
   `pet:spot:x,y` / `zzz:spot:x,y`; standing and reduced-motion sit pets keep `petw:own` / `petw:remote:<seatId>`.
5. **Wiring (RoomMap.tsx, ownMove.ts, remoteMove.ts).**
   - `restOwners` = `[ownMotion, ...remoteList]` filtered to a pet and a `stand`/`sit` rest. `petOwnersRef.current` is
     assigned in render before `useWalks`; `getPetOwners` is a `useCallback` with empty deps (the GAME-041 rework
     pattern, `RoomMap.tsx:262-263`). It goes to `useOwnSync` and `useRemoteSync`. `restsOf` in both stores then
     yields `pets: { rests, owners }`. Presence walks (`useWalks`) are seat-to-seat and need no owners.
   - `ownersKey = JSON.stringify(restOwners.map((m) => [m.who.seed, m.who.pet, m.rest]))`;
     `offSeat = useMemo(() => grid ? offSeatRests(restOwners, grid, petRests) : undefined, [ownersKey, grid, petRests])`.
   - `sleepKey` = the seeds of sit owners with `walk === null`; `sleepers = useMemo(() => offSeatSleepers(...),
     [offSeat, sleepKey])`; `pets = useMemo(() => restingPets(list?.pets, sleepers), [list?.pets, sleepers])`. This
     replaces `list.pets ?? []` (the GAME-040 nit), so WalkLayer's `[pets]` effects (`nextSince`, redraw) run only when
     the set changes. The sleep timer starts when this browser first draws the owner seated at rest (OQ-254) and drops
     on stand-up because the key leaves `pets` (`nextSince`, `pet.ts:114-120`). The 125 ms timer path already covers
     `pets` (`WalkLayer.tsx:159-160`, `263-267`), so zzz ticks at 8 fps or less and stops while the tab is hidden.
   - Reduced motion: `idleOn` is false (`idle.ts:105`), so `list.pets` is undefined and `restingPets` returns the empty
     constant. No sleeper is drawn and no zzz; `follow` draws the static `sit` at `offSeat[seed]`.
6. **Busy demo.** Use `restingPets` for `pets`. Add 3 `remote` motions sitting on the first sofas' spots
   (`grid.sitSpots`), with pets, and `offSeat`. Then run the checks and the AC3 table.

Rules:
- R1: the allocator and helpers are in `src/lib/sprites` (pure, no DOM). The ui files import lib only. `pnpm check:layers`.
- R2, R6, R7: not touched (no schema, no server, no route).
- R3: no env.
- R4: only the files above.
- R5: tests listed, checks green.
- D78: nothing stored or sent. Scope grep as in GAME-041: no change under `src/server/**`, `src/app/api/**`,
  `src/lib/realtime/**` or `src/lib/presence/**`, and no added `fetch`, `apiFetch`, `localStorage`, `sessionStorage` or
  `document.cookie`.

Domain focus: no dates, names or pagination here. The empty and null cases are covered: no owners, no rests, no pet, an
owner at the seat, and idle off.

## Specialist input used
Reused from GAME-041 (no new consult, per the batch orchestrator):
- **software-architect**:
  - **R-f, adopted.** Two phases: seat rests unchanged, then off-seat rests of own and remote motions in member-id order
    with the seat tiles reserved. The inputs are destinations. Also adopted: optional `reserved` on `restTiles`, the
    stand order "behind, then sides", and the overlap fallback. Added an `order` option so the stand order reuses
    `restTiles` instead of a second loop.
  - **R-g, adopted.** Hand-offs at `petTo`, and a distinct sleep key per sofa spot (`spot:x,y|memberId`). Off-seat rests
    go into the WalkLayer `pets` input only when `walk === null`, and that input is memoised. **Changed:** the painter
    ids are `pet:spot:x,y` / `zzz:spot:x,y` (the existing `petPainters` ids, fed a `spot:` seatId) instead of
    `petm:<seatId>`. That reuses the GAME-040 sleep, zzz and mask code unchanged.
  - **R-h, adopted.** Reduced motion gives a static `sit` with no sleep or zzz, gated through `idleOn` / `list.pets`.
  - **F8, adopted.** Middle sofa spots overlap and end spots take the side tile. The "behind" tile of a 1-deep sofa may
    be masked by the sofa art; that is accepted under the literal rule (Decision 5).
  - Risks "owner pause", "rest hops" and "render churn" are handled by Decisions 3 and 4 and by the memoised inputs.
- **frontend-developer**:
  - **§3 "Pets of members away" (`restForMotion`), adopted** as `offSeatRests` with the same `isFree` / taken /
    member-id ordering as `restTiles`.
  - **§5, adopted.** The away-pet path obeys the `idleOn` switch.
  - **§6, adopted.** No per-frame allocation (the allocation is memoised in RoomMap, not computed in `draw`). The nit is
    fixed with a module constant, and the busy fixture covers the new pets.
  - **OQ 3 / OQ 4 defaults, adopted.** Behind, then the fallbacks; sleep only when sitting.
  - **OQ 7, adopted.** `since` starts when the pet is drawn at rest.
- **GAME-041 review**: the chain-timing tests stay (`move.test.ts:715`). Its "GAME-041.1 must keep the chain-timing
  tests" follow-up is met by keeping them unchanged and adding the reserved-behind row.

## Assumptions
- `Who.seed` (avatar seed) is the member id used by `RestAnchor.memberId` (`placement.ts:774`), so seat and off-seat
  pets sort in one id space. One member has one motion (own or remote, never both).
- Owner tiles are "taken" from the start, as `restTiles` already does for chair tiles (`pet.ts:81`). So a pet never sits
  on another off-seat owner's tile. This follows the existing code; it is not a new rule.
- Several remote motions re-targeted in one `reconcile` call each see the others' previous destinations. A contested
  tile then gives a hop at the end of a walk (Decision 3). This is rare.
- `getPetOwners` reads render-time motions. A store update that lands between renders uses the previous set, with the
  same hop at worst (the GAME-041 `getPetRests` pattern, accepted in its review).
- A kiosk `face` turn changes `rest.dir`. The standing pet re-sits behind the new facing at once (GAME-041 behaviour,
  unchanged).
- Hotspots:
  - No ticket is `IN_PROGRESS` or `REVIEW`.
  - SIM-225 is `DONE`. It is a Profile-tab redesign and is not expected to touch these files.
  - GAME-042 (same batch, built after this one) is likely to edit `depth.ts`, `WalkLayer.tsx` and maybe `RoomMap.tsx`
    for pet clicks, so expect a rebase there.
- Pets at south-facing `desk.single` seats stay hidden behind the desk (accepted in GAME-040). The OQ-253 art-cover
  revision stays out of scope.

## Decisions for Ming (batch 2026-12-17-3; the plan is built on the defaults)
1. **Who takes part in the off-seat allocation.** Default: every own and remote character with a pet whose destination is off its seat (standing or on a sofa / public chair), including those still walking there, ordered by member id; their own tiles count as taken. Alternative: only characters already at rest (fewer hops while walking, but `petTo` can disagree with the final tile).
2. **Standing order.** Default: behind, then left, then right (as seen from the owner's facing), else overlap the owner's tile with the 8 px offset. Alternative: behind, then right, then left.
3. **Hops.** Default: when a member with a lower id takes a resting pet's tile, that pet re-sits at once on its next candidate (no walk). The same small hop can happen at the end of a walk if its tile was claimed meanwhile. Rare and identical in every browser. Alternative: animate a one-tile walk (more code, new timer).
4. **Pause at the end of a walk when the tile behind is taken.** Default: the pet walks 2 steps to the side tile while the owner holds the end pose (up to 714 ms, the GAME-041 Q2 rule). A held arrow key never waits for it. Alternative: the pet hops to the side tile (no pause).
5. **Sofa "behind" tile.** Default: literal OQ-253 ("Giữ luật cũ"). For a 1-deep sofa, the tile north of it can be chosen and the sofa art may hide the pet there. This goes with the existing OQ-253 art-cover follow-up. Alternative: skip "behind" for sofas now (a rule change).
6. **Off-seat sleep.** Default: only on a sofa or public chair, after 60 s from when this browser draws the owner seated there. It wakes and resets on any stand-up or move, and sofa ↔ seat restarts the timer (`spot:x,y|memberId` vs `seat|memberId`). Standing pets never sleep.
7. **Busy demo for AC3.** Default: add 3 sofa sitters with pets to `/dev/roommap-busy`, so the measurement covers the allocator, off-seat sit pets and their zzz. This is a dev page only. Alternative: measure without them (only the nit and the standing own pet).

## Blocking questions
None.

## Split proposal
None. Estimate: about 200 lines of product code (pet-follow ~90, RoomMap ~35, depth ~20, BusyRoomDemo ~25, the rest
small) plus about 350 lines of tests.

Follow-ups (not in this ticket, unchanged): OQ-253 revision for tiles covered by furniture art (desk and 1-deep sofa);
hide the zzz of a fully hidden pet; `petFrameKey` repaint for sleeping pets with missing frames; busy-fixture member id
order.
