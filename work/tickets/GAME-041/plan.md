Status: READY

# Plan — GAME-041: Pets follow their owner on the check-in map (slice "Pet follows walkers")

This plan covers the first slice of the split (see `## Split proposal`, Decision Q1). It meets all four acceptance
criteria of the ticket. Resting away from the seat with the full OQ-253 rule (sofa and public chair), off-seat sleep
and zzz go to the proposed GAME-041b.

## Scope summary
Ticket `work/tickets/GAME-041/ticket.md` › Scope:
> - Optional client-only `petFrom` tile on `ActiveWalk`; shared progress helper out of `walkFrame`; pet at the owner's progress index on `[petFrom, ...path]`.
> - `petTileAt(motion, now)` for re-routes and chained arrow steps (no jumps); walk-in enters behind the owner, walk-out starts beside the chair.
> - Own, remote and presence walks; pet walk frames on the WalkLayer timer key; reduced motion: no follow animation.

Spec `docs/spec-v1.md` VIS-08 (lines 2559-2564):
> **Following on the check-in map.** The equipped pet of every character drawn on the check-in map (own and others', PRE-06, PRE-09) follows its owner one tile behind along the owner's PRE-07 / PRE-09 walk path at the same speed: on walk-in it enters behind the owner, on walk-out it leaves behind the owner, and on a free move it walks the owner's path one tile behind. The pet's position is computed in each browser from the owner's drawn path and the room's saved layout only: no server call, no position sync, nothing stored, no audit (display-only, D78; PRE-09 shared positions are unchanged). Pets do not block anyone and may overlap characters and each other.

VIS-08 (2565-2566, the part this slice implements):
> **Resting.** When the owner stands still, the pet sits on the tile behind them. When the owner sits (own seat, …), the pet sits on a free tile beside the chair, or overlaps the chair's tile when none is free (rule: OQ-253).

VIS-08 (2570-2576):
> **Drawing.** Pets are depth-sorted with characters and furniture by tile row … Performance: one extra small sprite per character; a busy room stays within the VIS-05 bar (8 walkers, their pets and ambient animation) …
> **Reduced motion.** The pet shows its static `sit` frame at its resting tile and jumps with its owner; no walk or sleep animation and no "zzz".

OQ-252 (4473-4476): "`walk` with 4 frames per direction for `s`, `e`, `n` (`w` mirrored; frame 0 doubles as standing) … about 90 ms per walk frame as VIS-02".
OQ-253 (4477-4482) as accepted in GAME-040 (Ming, 2026-12-17: "Giữ luật cũ", `work/tickets/GAME-040/review.md:80`): left, right, behind the chair, first free and not taken in member id order, else overlap the chair tile with an 8 px offset.
PRE-07 (1799-1805): walk-in from the door to the chair, walk-out the reverse; Esc skips every walk; reduced motion shows the end state; walk-out starts from the character's current free position. Fade at the chair when there is no door.

Out of scope (ticket): server-shared pet positions (§10), several pets out at once. Out of this slice: the OQ-253
candidate rule around sofa and public-chair sit spots, off-seat sleep and zzz (GAME-041b).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The pet stays exactly one tile behind at the owner's speed and ends on its rest tile (unit tests). | `pnpm test`: `pet-follow.test.ts` › "one index behind" (sampled every 16 ms, uncapped and 4.3 s-capped walks), "ends on its rest tile" (stand end, seat rest adjacent, seat rest two apart, overlap rest, sit-spot overlap), "walk-in enters behind", "walk-out leaves behind"; `walk.test.ts` › `walkProgress` phases; `move.test.ts` › "settle waits for petTailMs". |
| 2 | Re-routing mid-walk and repeated arrow steps never make the pet jump (tests). | `pnpm test`: `move.test.ts` › "re-route mid-segment is continuous", "three re-routes in a row", "10 chained arrow steps", "petFrom is on or next to path[0] (seeded fuzz, 200 walks)", "clamp"; `remote.test.ts` › "re-target mid-walk is continuous". A jump = any 16 ms sample delta larger than `16 / segMs` tiles + 1e-9. |
| 3 | Other members' pets follow their synced characters with no new server data. | `pnpm test`: `remote.test.ts` › "remote walk carries pet fields from Ctx.pets"; `walk.test.ts` › "planWalk stamps pet fields", "present() fills who.pet"; `depth.test.ts` › "remote and presence walkers get a pet painter". Grep: `git diff origin/main -- src` shows no change under `src/server/**` or `src/app/api/**`, and no `fetch`, `apiFetch`, `localStorage`, `sessionStorage`, `document.cookie`. No change in `src/lib/realtime/**` or `src/lib/presence/**`. |
| 4 | Reduced motion: no follow animation; performance within the VIS-05 bar. | `pnpm test`: `move.test.ts` › "reduced: no walk and no pet fields"; `depth.test.ts` › "reduced: standing owner's pet is the static sit frame behind". Browser: the GAME-040 method (see *AC4 measurement* below), with a before/after table recorded in `review.md`. |

**AC4 measurement (reviewer runs it, same as GAME-040 review attempt 1).** `next dev`, Playwright Chromium headless,
deviceScaleFactor 1, viewport 1600x1000, page `/dev/roommap-busy`. Read `[data-testid=frame-readout]` 5 times, 2 s
apart, after the window settles, at 1x and at 2x. "Before" = a worktree of `origin/main`; "after" = this branch, where
the 8 walkers and the standing own character have pets (8 walking pets + 1 standing pet + the resting seat pets).
Table columns: build, 1x "over 20 ms", 2x "over 20 ms", p50, p95. Pass: 1x "over 20 ms" is 0.0% in all samples; p50
16.7 ms at both zooms; the 2x median is not above the highest `main` sample of the same run (2x is the headless
software-render baseline, as in GAME-040). Save the screenshots in the scratchpad and list their paths.

## Ming verification after merge
- Visual pass on the real check-in map, light and dark themes (D138): own walk-in, free moves, arrow-key steps, sitting on a sofa, back to the seat, check-out; another member's pet following their character (two accounts, two browsers).
- Reduced motion on a real device: no walking pet; the pet appears at its rest tile with its owner.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/walk.ts` | `Who.pet?: string` (l.29); `ActiveWalk` optional `petFrom?: PetTile`, `petTo?: PetTile`, `petTailMs?: number` (l.44-62); new exported `walkProgress(w, now)`; `walkFrame` (l.230-277) reads it; `present()` (l.73-86) fills `who.pet` from `SeatView.pet`; `planWalk` (l.133-195) and `startWalks` (l.198-215) take optional `rests` and stamp the pet fields; pure pet-path helpers `petNode(w, k)` and `petBridge(w)` | Data contract (R-a), shared progress helper (R-b), presence walks (AC3) | no |
| `src/lib/sprites/move.ts` | `Ctx.pets?: { rests: PetRests }` (l.36-42); `origin` (l.76-117) uses `walkProgress`; `build` (l.120-148) stamps `petFrom` = `petTileAt`, `petTo` = `petRestTile` of the new rest, `petTailMs`, with the adjacency clamp; `presenceMove` (l.336-387) passes `c.pets?.rests` to `planWalk`; `fadeOut` (l.316-330) gets `petFrom` | Re-route and chain continuity (AC2), own and remote walks | no |
| `src/lib/sprites/pet-follow.ts` (new) | `PetTile`, `PetRests`, `petRestTile`, `petTileAt`, `petFrame`, `PetFrame` | One source for the pet's position (R-c, R-d) | no |
| `src/lib/sprites/pet.ts` | Export `OVERLAP_DX` (l.70); new `petPoseOps(manifest, prefix, pose, x, y, dx)` (walk frame, `w` mirrored unless `walk.w.*` exists, fallback `sit.<d>`, else `[]`); `petOps` unchanged | Walk frames and the uploaded-pet fallback (Q5) | no |
| `src/lib/sprites/depth.ts` | `layerPainters` (l.131-184): walkers entries take optional `walk`, `own` takes optional `motion`, new optional `petGrid`; new `walkingPetPainter` (ids `petw:<walk id>`, `petw:own`, `petw:remote:<seatId>`), masked like characters | Drawing walking and standing pets in depth order | no |
| `src/lib/sprites/placement.ts` | Extract l.754-769 into exported `seatPetRests(anchors, grid)`; `buildDrawList` calls it; `DrawList` (near l.124) gets `petRests?: Readonly<Record<string, PetRest>>` (every occupied seat with a pet, any presence) | Walk planners need the seat rest tile (R-e) | no |
| `src/lib/sprites/remote.ts` | `reconcile` (l.79-84) forwards `c.pets` into the `moveTo` context | Remote walks get pet fields (AC3) | no |
| `src/ui/roomlayout/WalkLayer.tsx` | New optional prop `petGrid`; pass `walk: w` in `walkers` (l.178), `motion: cur.own` in `own` (l.179-182), `petGrid` to `layerPainters` | Paint the pets; the rAF loop already runs during walks | no |
| `src/ui/roomlayout/RoomMap.tsx` | `petRests` memoised by value from `list?.petRests`; pass to `useWalks` (l.267), `useOwnSync` (l.285), `useRemoteSync` (l.304); `petGrid={grid}` on `WalkLayer` (l.633) | Feed the planners without a render cycle | no |
| `src/ui/roomlayout/useWalks.ts` | Input `petRests?`; `startWalks(..., { reduced, transition, rests })` (l.82) | Presence walks stamp pet fields | no |
| `src/ui/roomlayout/ownMove.ts` | `whoOf` (l.48-51) adds `pet`; `OwnSync.petRests?`; `ctx()` (l.150-159) and `presence()` (l.249-253) add `pets`; `useOwnSync` deps (l.329-340) add `i.petRests` | Own walks (AC1, AC2) | no |
| `src/ui/roomlayout/remoteMove.ts` | `RemoteSync.petRests?`; `ctx()` (l.53-54), `sync` reconcile ctx (l.87-93) and `presence` (l.105) add `pets`; `useRemoteSync` deps (l.132) add `i.petRests` | Remote walks (AC3) | no |
| `src/app/dev/roommap-busy/BusyRoomDemo.tsx` | Walkers' and the own character's `who` get `pet: \`pet.${PET_IDS[n % 4]}\``; pass `petGrid={grid}` | AC4 measures 8 walking pets | no |
| `src/lib/sprites/walk.test.ts` | New and updated cases (below) | R5 | no |
| `src/lib/sprites/move.test.ts` | New cases (below) | R5 | no |
| `src/lib/sprites/pet-follow.test.ts` (new) | New cases (below) | R5 | no |
| `src/lib/sprites/pet.test.ts` | `petPoseOps` cases | R5 | no |
| `src/lib/sprites/depth.test.ts` | Pet painter cases | R5 | no |
| `src/lib/sprites/placement.test.ts` | `seatPetRests` / `petRests` cases | R5 | no |
| `src/lib/sprites/remote.test.ts` | Remote pet cases | R5 | no |
| `src/ui/roomlayout/ownMove.test.ts` | `whoOf` pet, ctx pets | R5 | no |
| `src/ui/roomlayout/remoteMove.test.ts` | sync passes `petRests` | R5 | no |

No High path is touched (none of these match `.claude/loop.config.md` › High paths). Existing tests that compare a
whole `Who` or `Intent` with `toEqual` may need `pet` added to the expected value when the fixture view has a pet;
record any such update in impl-log. `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap` must not change.

## Data model / migration
None. Client-only optional fields on in-memory types; nothing stored or sent (D78).

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `walk.test.ts` › walkProgress › "without petTailMs the phase boundaries equal the old walkFrame ones" (lead, walk, tail, done at the boundary ms ±1) | R-b, no regression |
| `walk.test.ts` › walkProgress › "petTailMs: walk ends at leadMs + walkMs, then tail, then petTail, done at duration" | AC1 |
| `walk.test.ts` › walkProgress › "capped walk: segMs = walkMs / segments" | AC1 (same speed) |
| `walk.test.ts` › walkFrame › "owner holds endPose at the path end, done false, during petTail" | AC1 |
| `walk.test.ts` › present/diffPresence › "who.pet comes from SeatView.pet; absent without a pet" | AC3 |
| `walk.test.ts` › planWalk › "in: petFrom = door tile, petTo = seat rest, petTailMs = bridge × segMs" | AC1, walk-in |
| `walk.test.ts` › planWalk › "out: petFrom = seat rest, no petTo, petTailMs 0" | walk-out (Q3) |
| `walk.test.ts` › planWalk › "move: petFrom = rests[from], petTo = rests[to]" | AC1 |
| `walk.test.ts` › planWalk › "no who.pet: no pet fields and duration unchanged" | no regression, cost |
| `walk.test.ts` › planWalk › "seat without a rest entry: petFrom = path[0], no petTo" | robustness |
| `walk.test.ts` › planWalk › "fade in/out: petFrom = the seat rest tile" | Q9 |
| `walk.test.ts` › startWalks › "reduced: NO_WALKS (no pet state)" | AC4 |
| `pet-follow.test.ts` › petFrame › "one index behind: sampled every 16 ms, the pet is at index pos on [petFrom, ...path]" (uncapped) | AC1 |
| `pet-follow.test.ts` › petFrame › "one index behind on a 4.3 s-capped presence walk" | AC1 (owner's speed) |
| `pet-follow.test.ts` › petFrame › "ends on its rest tile": stand end (bridge 0, ends on path[len-2]); seat rest adjacent to path[len-2] (bridge 1); seat rest two apart (bridge via the chair tile, 2); overlap rest (bridge 1, dx eases 0 → OVERLAP_DX); sit-spot end (overlap, Q7) | AC1 |
| `pet-follow.test.ts` › petFrame › "walk-in enters behind: holds at the door for one segment, then trails" | walk-in (Q4) |
| `pet-follow.test.ts` › petFrame › "walk-out leaves behind: starts at the seat rest, alpha 0 with the owner at done" | walk-out (Q3) |
| `pet-follow.test.ts` › petFrame › "lead holds at petFrom; tail holds at path[len-2]; zero-length segment holds with walk frame 0" | AC1 |
| `pet-follow.test.ts` › petFrame › "frame = floor(pos*4 + .5) % 4 and dir = walkDir of the pet segment" | OQ-252 (Q8) |
| `pet-follow.test.ts` › petFrame › "fade: at petFrom with the owner's alpha" | Q9 |
| `pet-follow.test.ts` › petFrame › "no who.pet: null" | cost |
| `pet-follow.test.ts` › petRestTile › "stand: the tile behind rest.dir"; "behind blocked or outside the room: owner tile + OVERLAP_DX"; "sit: spot tile + OVERLAP_DX"; "seat: rests[seatId]; missing: null" | Q7 |
| `pet-follow.test.ts` › petTileAt › "lead → petFrom; walk segment i → node i; tail → path[len-2]; petTail → nearer bridge node; done or no walk → petRestTile" | R-c, AC2 |
| `move.test.ts` › "re-route mid-segment is continuous" (16 ms samples across the switch; max delta ≤ 16/segMs tile) | AC2 |
| `move.test.ts` › "three re-routes in a row: no jump" | AC2 |
| `move.test.ts` › "10 chained arrow steps (moveTo + settle with held key): continuous, never more than 1 tile behind, ends on path[len-2] of the last step" | AC2 |
| `move.test.ts` › "petFrom is on or 4-adjacent to walk.path[0] (seeded fuzz: 200 random moveTo/settle/presenceMove sequences)" | AC2 invariant |
| `move.test.ts` › "clamp: a petFrom farther than one tile from path[0] becomes path[0]" | Q6 |
| `move.test.ts` › "petTailMs is in duration; settle returns m before t0 + duration; a chained step starts at t0 + duration" | R-d risk |
| `move.test.ts` › "no who.pet: built walks have no pet fields; durations unchanged" | no regression |
| `move.test.ts` › "reduced: moveTo and presenceMove create no walk and no pet fields" | AC4 |
| `move.test.ts` › "presenceMove out from a stand: petFrom = petTileAt; move to a new seat: petTo = rests[to]" | walk-out, AC1 |
| `remote.test.ts` › "remote walk carries petFrom/petTo from Ctx.pets" | AC3 |
| `remote.test.ts` › "re-target mid-walk is continuous" | AC2, AC3 |
| `remote.test.ts` › "unseen or no walker slot: no walk; the pet rest moves with the owner" | Q6 |
| `pet.test.ts` › petPoseOps › "walk.<d>.<n> keys; w mirrors e; walk.w.<n> used when present" | OQ-252 |
| `pet.test.ts` › petPoseOps › "missing walk frame falls back to sit.<d>; both missing returns []" | Q5 |
| `pet.test.ts` › petPoseOps › "fractional tile position rounds like walkerOps; dx added" | drawing |
| `depth.test.ts` › layerPainters › "presence walker with a pet adds petw:<id> at petFrame, before the owner on a baseY tie" | drawing, AC3 |
| `depth.test.ts` › layerPainters › "remote walking and remote standing pets get painters; seat rest draws none" | AC3 |
| `depth.test.ts` › layerPainters › "own standing at rest: static sit painter on the tile behind" | Q7 |
| `depth.test.ts` › layerPainters › "walking pet is masked by an occluder whose front row is below it" | drawing |
| `depth.test.ts` › layerPainters › "reduced (no walks): standing owner's pet is the static sit frame; no zzz painter" | AC4 |
| `depth.test.ts` › layerPainters › "no pet prefix: no pet painter" | cost |
| `placement.test.ts` › "seatPetRests equals the rest tiles buildDrawList uses; list.petRests includes away and vacant seats" | R-e |
| `ownMove.test.ts` › "whoOf carries pet"; "a move walk stamps petTo from OwnSync.petRests" | AC1 |
| `remoteMove.test.ts` › "sync with petRests: remote walks get pet fields" | AC3 |

## Approach
1. **`walkProgress` (walk.ts).** `walkMs = duration - leadMs - tailMs - (petTailMs ?? 0)`, `segs = path.length - 1`,
   `segMs = walkMs / segs`. Phases by `t = now - t0`: `lead` (`t < leadMs`), `walk` (`t < leadMs + walkMs`; `pos`,
   `i`, `f` as today at l.258-263), `tail` (`t < leadMs + walkMs + tailMs`), `petTail` (`t < duration`; `petPos = segs +
   (t - leadMs - walkMs - tailMs) / segMs`), `done`. `walkFrame` and `origin` call it. Without `petTailMs` every
   boundary equals today's (`duration - tailMs === leadMs + walkMs`). Keep `walkFrame`'s outputs identical for
   existing walks; during `petTail` the owner is at `path[segs]` in `endPose ?? stand`, `done: false`.
2. **Pet path (walk.ts).** `P = [petFrom ?? path[0], ...path.slice(0, -1), ...bridge]`, read through `petNode(w, k)`
   (no per-frame array). `bridge`: `[]` when `petTo` is absent or equals `path[segs-1]`; `[petTo]` when 4-adjacent;
   `[path[segs], petTo]` when `petTo` is 4-adjacent to `path[segs]`; otherwise `[]` and `petTo` is dropped (the rest
   painter takes over; not reachable for seat or sit rests). `petTailMs = bridge.length × segMs`, added to `duration`.
3. **Stamping.** Only when `who.pet` is set. `planWalk(intent, grid, now, transition, rests?)`: in → `petFrom` = door
   `path[0]`, `petTo` = `rests[seat]`; out → `petFrom` = `rests[seat]`, no `petTo`; move → `rests[from]` / `rests[to]`;
   fades → `petFrom` = the seat's rest. `build` in move.ts: `petFrom = petTileAt(m, c.now, c.grid, c.pets?.rests)`,
   `petTo = petRestTile(nextMotion)` (none for mode `out`). Clamp in both builders: a `petFrom` that is neither equal nor
   4-adjacent to the new walk's first tile becomes that tile (Q6).
4. **`pet-follow.ts`.** `petRestTile(m, grid, rests)`: seat → `rests[m.seatId]` (null if none); stand → the tile behind
   `rest.dir` if in the room and `grid.free`, else the owner tile with `OVERLAP_DX[dir]`; sit → the spot tile with
   `OVERLAP_DX[dir]` (Q7). `petTileAt(m, now, grid, rests)`: by `walkProgress` phase, lead → `P[0]`, walk → `P[i]`,
   tail → `P[segs]`, petTail → the nearer bridge node (Q10), done or no walk → `petRestTile`. `petFrame(w, now)`:
   `{x, y, dx, pose, alpha}` or null; position = `P` at the owner's `pos` (walk) or `petPos` (petTail); `dx` eases from
   `petFrom.dx` to 0 over the first segment and from 0 to `petTo.dx` over the last bridge segment; moving pose
   `walk.<dir>.<floor(pos*4+.5)%4>` (Q8); lead, tail and zero-length segments hold with `walk.<dir>.0`; done → `sit`
   facing `endPose?.dir ?? last dir` at the final node; out + done → alpha 0; fade → `petFrom` with the owner's alpha.
5. **Seat rests (placement.ts).** Move l.754-769 into `seatPetRests(anchors, grid)`; `buildDrawList` uses it and returns
   `petRests` when `art.pets`. Output and goldens unchanged.
6. **Drawing (pet.ts, depth.ts).** `petPoseOps` builds the shadow + frame at `Math.round(x * TILE) + anchor + dx`.
   `layerPainters`: for each walker with `walk` and `who.pet`, for `own.motion` and each remote motion, emit a `kind:
   "pet"` painter at `baseY = (y + 1) * TILE` with `masksFor`. At rest: stand and sit rests draw the static `sit` frame
   from `petRestTile`; seat rests draw nothing (the static layer / idle `pets` already do). No sleep, no zzz off-seat.
7. **Wiring (ui).** `RoomMap`: `const petRestKey = JSON.stringify(list?.petRests ?? null)` and
   `useMemo(() => list?.petRests, [petRestKey])` so the object is stable across presence-driven rebuilds; pass it to
   `useWalks`, `useOwnSync`, `useRemoteSync`; `petGrid={grid}`. `useWalks` reads it at intent time (as it reads the
   grid). No new effect, no new timer: walking pets ride the existing rAF loop; standing pets repaint with their owner.
8. **Busy demo.** Give the 8 walkers and the own character pets; pass `petGrid`. Then run the checks and the AC4 table.

Rules: R1 — all new logic in `src/lib/sprites` (pure, no DOM); ui imports lib only; `pnpm check:layers`. R2, R6, R7 —
not touched (no schema, no server, no route). R3 — no env. R4 — only the files above. R5 — tests listed; checks green.
D78 — nothing stored or sent. The GAME-040 nit `list.pets ?? []` is **not** fixed: this plan does not add to the
`pets` prop, and the new `petRests` input is memoised by value, so the nit stays a follow-up.

## Specialist input used
- **software-architect** — adopted R-a (`Who.pet`, `petFrom`/`petTo`/`petTailMs`), R-b (`walkProgress`), R-c (`petTileAt` as the single source, invariant test), R-d (bridge inside `duration`), R-e (exported `seatPetRests`), R-h (reduced), R-i (scope grep), R-j (split). Deferred R-f (allocator) and R-g off-seat sleep keys to GAME-041b. Changed R-e slightly: `seatPetRests(anchors, grid)` plus `DrawList.petRests` instead of `(layout, specs, shapes, views)`, because the seat anchors come from `libraryOf` and `REGISTRY[...].dir` inside `buildDrawList` (`placement.ts:558-593`) and `walkGrid` derives `dir` differently (`walk-path.ts:86`); one code path keeps the tiles identical. The value-keyed memo removes the render cycle the architect warned about.
- **frontend-developer** — adopted the progress maths (§1), `petTileAt` placement (§2), walk-in one segment behind (§3, OQ 2), reduced motion (§5), performance method and busy fixture (§6), test style with 16 ms sampling (§7), the `sit` fallback for uploaded pets (OQ 6), the remote snap/clamp (§4). **Reconciled:** end of walk — took the architect's bridge inside `duration` over a pet-only tail after `duration`, because `settle` sets `walk = null` at `t0 + duration` (`move.ts:256-258`) and would cut the tail off. Walk-out — no `petSeat` field: `petFrom` is stamped from the rests resolver when the walk is planned, so the seat reference is not needed later. Split — took the architect's cut (all three walker kinds in this slice) instead of 041a = own walks only, because the remote and presence paths reuse the same builders and AC3 is in this ticket. Deferred §3 "pets of members away" and the sit-spot rule to GAME-041b. Did not fix the `list.pets` nit (see Approach).

## Assumptions
- `grid.spots[seat]` (walk.ts) and `seatItems` chair tiles (placement.ts) name the same tile for every seat, so `rests[seat]` is adjacent to or on the walk's chair spot; the bridge falls back safely if not.
- A walk with fewer than 2 path tiles keeps today's behaviour; `walkProgress` is only called for `kind: "walk"` with `segs >= 1` (the busy demo's `[pick()]` fallback stays as is).
- A seat-to-seat presence move whose old seat no longer lists the member has no `rests[from]`: the pet starts on the owner's tile (clamp) and trails from there.
- Until the atlas loads, `list` is null and walks carry no `petTo`; the pet then ends on `path[len-2]` and the static layer takes over at the seat. Rare, first second only.
- `MAX_WALKERS = 8` still caps presence walks only; one pet per walker, so at most one extra painter per drawn character.
- Hotspots: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on this board. SIM-224 (other session, waiting for merge) regenerates `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap`; this plan keeps placement output identical, so expect at most a trivial rebase.
- Accepted GAME-040 behaviour stays: pets resting at south-facing `desk.single` seats are hidden by the desk; a walking pet may pass behind furniture and be masked there.

## Decisions for Ming (batch 2026-12-17-2; plan is built on the defaults)
1. **Q1 Split.** Default: yes. This ticket = "Pet follows walkers" (own, remote and presence walks, walk-in/out, reduced motion, all 4 ACs). New GAME-041b "Pets at rest away from the seat" for the rest (see `## Split proposal`).
2. **Q2 End of a walk.** Default: the pet walks a short bridge to its rest tile inside the walk; the owner holds the end pose (seated) for up to 2 steps (≤ 714 ms) while it does. Alternative: the pet hops onto the rest tile.
3. **Q3 Walk-out.** Default: the pet vanishes together with its owner at the door (one tile behind). Alternative: the owner waits one step for the pet.
4. **Q4 Walk-in.** Default: the pet appears at the door with the owner, waits one step, then follows one tile behind.
5. **Q5 Uploaded pets without walk frames.** Default: draw the `sit.<d>` frame while moving; draw nothing if that is missing too (as GAME-040).
6. **Q6 Remote restarts and snapshots.** Default: if the pet is not on or next to the owner's new start tile, it starts on the owner's tile (never slides across the room). When the owner jumps (reduced motion, first seen after a reload, no walker slot), the pet jumps with it.
7. **Q7 Rest away from the seat in this slice.** Default: standing → the tile behind (the last tile of the path; after a kiosk turn, behind the new facing); if that tile is blocked, overlap the owner's tile with the 8 px offset. Sitting on a sofa or public chair → overlap the spot tile with the 8 px offset (the OQ-253 fallback), no sleep. GAME-041b replaces this with the full OQ-253 order.
8. **Q8 Walk frame rate.** Default: OQ-252's ~90 ms per frame, the owner's step formula, painted by the existing walk loop; rest frames stay on the 8 fps timer key. (The ticket says "pet walk frames on the WalkLayer timer key"; that timer does not run during walks.)
9. **Q9 No door (fade).** Default: the pet fades in or out at its rest tile with its owner.
10. **Q10 Re-route during the pet's end bridge** (the ≤ 0.7 s while the owner sits down). Default: the pet starts the new walk from the nearer tile of its bridge step (a shift of at most half a tile). Mid-walk re-routes and arrow steps have no shift at all (AC2).

## Blocking questions
None.

## Split proposal
- **This plan — GAME-041 "Pet follows walkers"**: R-a to R-e (`Who.pet`; `ActiveWalk.petFrom`/`petTo`/`petTailMs`; `walkProgress` shared by `walkFrame` and `origin`; `petTileAt`; the bridge to the rest tile; exported `seatPetRests`), own, remote and presence walks, walk-in and walk-out, fades, reduced motion; standing owner's pet on the tile behind (`path[len-2]`), no allocator; interim sit-spot overlap (Q7). Meets AC1-AC4. Estimate: about 300 lines of product code plus tests.
- **Follow-up (not created; the orchestrator creates it once Ming agrees) — GAME-041b "Pets at rest away from the seat"**: depends on GAME-041. The phase-2 allocator (architect R-f: seat anchors reserved first, then off-seat rests of own and remote motions in member id order, optional `reserved` set on `restTiles`); the OQ-253 order around sofa and public-chair sit spots (literal rule, "Giữ luật cũ"); standing rest "behind, then side tiles, then overlap" through the allocator; off-seat sleep after 60 s and zzz for sitting owners with distinct keys (`petKey("spot:x,y", memberId)`), merged into the WalkLayer `pets` input (memoised; fix the `list.pets ?? []` nit there); reduced motion for those rests (static `sit`, no zzz). Areas ui, architecture; size M.

Other follow-ups (unchanged from GAME-040): OQ-253 wording on tiles covered by desk art; hide the zzz of a fully hidden pet; `petFrameKey` repaint for sleeping pets with missing frames; busy-fixture member id order.
