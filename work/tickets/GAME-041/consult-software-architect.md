# Consult — software-architect — GAME-041 (2026-12-17)

## GAME-041 software-architect consult (read-only)

### Findings

**F1. The walk model has three kinds of walker, and they all go through two builders.**
- Presence walks of seated others are built by `planWalk` and `startWalks` (`src/lib/sprites/walk.ts:133-215`), started from `useWalks` (`src/ui/roomlayout/useWalks.ts:81-83`).
- Own and remote motions are built by `go`, `build` and `presenceMove` (`src/lib/sprites/move.ts:120-148`, `160-244`, `336-387`).
- Remote motions reuse `moveTo` and `presenceMove` through `reconcile` and `presenceRemote` (`src/lib/sprites/remote.ts:48-137`).
- A presence walk can be adopted as the own walk (`useWalks.ts:92-99`).

So a field on `ActiveWalk` (`walk.ts:44-62`) is carried by every path, including adoption. That makes `ActiveWalk` the right home for `petFrom`.

**F2. The progress maths exists twice.**
- `walkFrame` computes it at `walk.ts:257-263`.
- `origin` re-derives the same `pos`, `i` and `f` at `move.ts:92-101`.

A shared helper removes this drift risk. `petTileAt` also needs exactly this split: lead, walk at segment `i` with fraction `f`, tail, done.

**F3. The re-route maths already works for a pet that is one index behind.**
- `build` prepends `o.prefix` (the tile just left) and shifts `t0` back by `f` of a segment (`move.ts:128-140`). The owner's fractional progress therefore carries over.
- Take the extended path `ext = [petFrom, ...path]`. The owner is between `path[i]` and `path[i+1]`, and the pet is between `ext[i]` and `path[i]`.
- With the new walk's `petFrom = ext[i]`, the pet sits at the same `f` on the new walk: no jump.
- This holds for `f = 0`, for the lead (`ext[0]`), and for chained arrow steps. In that case `settle` (`move.ts:259-262`) builds from rest, and the stand rest's pet tile is the previous `path[len-2]`, which is adjacent to the new `path[0]`.

**F4. `Who` does not carry the pet.**
- `SeatView.pet` exists (`src/lib/sprites/layout.ts:49-50`) and the server already sends it (`map-view.ts:138`).
- But `Who` is `{seed, look, character}` (`walk.ts:29`). It is built without the pet in `present()` (`walk.ts:78-81`) and in `whoOf` (`src/ui/roomlayout/ownMove.ts:48-51`).

**F5. Rest tiles are computed inside `buildDrawList`, and nothing else can reach them.**
- `restOf` is computed at `placement.ts:748-769` for every occupied seat with a pet, whether or not the member is present. The result depends only on the layout and the views, not on presence.
- Only `idlePets` (present and idle) and `petStatic` leave the function (`placement.ts:798-805`).
- Away (`vacant`) and hidden (walk-in) seats are skipped at `placement.ts:798`, so the seat pet is not drawn while its owner is away or walking. That is correct for the check-in map.
- A walk-out needs `petFrom` = the seat rest tile, and a walk-in or seat move needs it as the end tile. Neither can get it today.

**F6. Sleep reset already works by membership.**
- `nextSince` keeps a time only for keys still present (`pet.ts:113-120`, `WalkLayer.tsx:142-150`).
- When the owner stands, the seat turns `vacant` or `away`, the key drops, and the timer restarts on return.
- Keys are `seatId|memberId` (`pet.ts:108`).

**F7. What the spec says about pets of members away from their seat.**
- VIS-08 *Following* (`docs/spec-v1.md:2559-2564`): the pet of every character drawn on the check-in map goes with it.
- VIS-08 *Resting* (`docs/spec-v1.md:2565-2569`): standing still → "the tile behind them"; sitting on a public chair or sofa → OQ-253 order around the spot, sleep after 60 s, wakes when the owner stands.
- PRE-09 (`docs/spec-v1.md:1788-1789`): the seat shows an empty chair, so no pet is drawn at the seat.
- Room maps (`docs/spec-v1.md:2577-2578`): the pet sits beside the seat by OQ-253, with no follow.
- Out of scope (§10, `docs/spec-v1.md:3445-3448`): server-shared pet positions, several pets out at once, wandering.
- "Pets do not block anyone and may overlap characters and each other" (`docs/spec-v1.md:2564`). Uniqueness is therefore an OQ-253 rest-tile rule, not a walking rule.

**F8. Sofa and public sit spots.**
- Sit spots are blocked tiles (`walk-path.ts:76-79`). A sofa faces `s`, and its seating row is the bottom row of its footprint (`sit-spots.ts:11-17`).
- Under literal OQ-253 (left, right, behind; Ming: "Giữ luật cũ", `work/tickets/GAME-040/review.md:80`):
  - Middle sofa spots have blocked neighbours, so the pet overlaps the spot with the ±8 px offset (`pet.ts:70`, `pet.ts:102`).
  - End spots get the tile beside the sofa.
  - The "behind" candidate is either sofa footprint (blocked) or, for a 1-deep sofa, the tile north of it. That tile is masked by the sofa art. This is the same class of problem as GAME-040 Issue 1 (`work/tickets/GAME-040/review.md:37-45`).
- The approach (front) tile is not a candidate.

**F9. The draw loop.**
- The rAF loop runs while any walk runs (`WalkLayer.tsx:227-239`), so pet walk frames ride on it.
- The timer key and `ticking` cover only the seat pets list (`WalkLayer.tsx:153-154`, `246-250`; `idle.ts:90-102`).
- Pet painter ids are `pet:${seatId}` and `zzz:${seatId}` (`depth.ts:98`, `109`). Walking or off-seat pets need distinct ids.

**F10. Walk speed is not always `STEP_MS`.** Presence walks are capped at 4.3 s (`walk.ts:149`, `move.ts:131`), so the per-segment time is `walkMs / segs`.

### Recommendations

**R-a. Data contract (all of it in `src/lib/sprites`; R1).**
- Add `pet?: string` (the draw prefix) to `Who`. Fill it in `present()` and `whoOf` from `SeatView.pet`. This satisfies AC3: no new server data.
- Add these optional client-only fields to `ActiveWalk`:
  - `petFrom?: Tile`
  - `petTo?: Tile` (the pet's rest tile at the end of the walk)
  - `petTailMs?: number`
- Absent fields mean the old behaviour, so `BusyRoomDemo`, `fadeOut` and the tests compile unchanged.

**R-b. Shared progress helper in `walk.ts`.**
- Add `walkProgress(w, now): { phase: "lead" | "walk" | "tail" | "petTail" | "done"; pos; i; f; segMs }`.
- `walkFrame` and `origin` (`move.ts:76-117`) both call it. Pure; tested once.

**R-c. `petTileAt(m, now, rests)` contract.**
- It returns the integer tile the pet stands on, or is leaving at `now`.
- It is exactly the `petFrom` for a walk built by `go` or `presenceMove` at `now`:
  - lead: `ext[0]`;
  - walk phase: `ext[i]`;
  - tail, done or no walk: the pet's rest tile for `m.rest`.
- `rests` is a pure resolver (the seat rest tile, plus the allocated stand or sit tile; see R-f).
- Pass `rests` through an optional `Ctx.pets` (`move.ts:36-42`). The deps of `reconcile`, `presenceRemote` and `ownMove` stay pure. `build` and `planWalk` stamp `petFrom` and `petTo` only when `who.pet` is set.
- Invariant to unit-test: `petFrom` is always equal or 4-adjacent to the new `path[0]`. This covers AC2.

**R-d. Pet position.**
- `petFrame(w, now)` places the pet at index `pos` on `[petFrom, ...path.slice(0, -1), ...bridge]`, where `pos` is the owner's index (so it uses the owner's `segMs`, which also respects the cap).
- `bridge` goes from `path[len-2]` to `petTo`:
  - 0 steps for a stand end (`petTo` = `path[len-2]`, "the tile behind");
  - 1–2 steps for a seat or sit end;
  - when the two tiles are 2 apart, it goes via the owner's end tile (pets may overlap).
- `petTailMs = bridge.length × segMs`, added to `duration` and excluded from the owner's `walkMs`. The owner holds `endPose` during it, and every `t0 + duration` check (`settle`, `walkRunning`, `running`, `walksDone`) still means "everything is at rest".
- This is the only way the pet "ends on its rest tile" (AC1) without a hand-off hop. The own `settle` sets `walk = null` (`move.ts:258`), so a pet-only tail beyond `duration` would be cut off.
- Walk-in: `petFrom` = the door tile (`path[0]`), so the pet enters behind the owner.
- Walk-out: `petFrom` = the seat rest tile, which is adjacent to or the same as the chair spot. There is no tail, so the pet vanishes with the owner.
- Fades: the pet fades at its rest tile with the same alpha.

**R-e. Expose seat rest tiles outside the draw list.**
- Extract `placement.ts:749-769` into an exported pure function, e.g. `seatPetRests(layout, specs, shapes, seatViews)`. Both `buildDrawList` and the walk planners call it.
- It does not depend on presence or walks, so there is no render cycle with `drawn` and hidden seats (`RoomMap.tsx:425-455`).
- Memoise it on layout and views.

**R-f. Determinism: one two-phase allocator.**
- Phase 1: the seat anchors, unchanged from GAME-040. Seat tiles never shift when someone walks or sits.
- Phase 2: off-seat rests of own and remote motions, ordered by member id, with the phase-1 tiles reserved. Add an optional `reserved` set to `restTiles` (`pet.ts:76-81`).
  - Sit spot: OQ-253 `sideTiles(spot.dir)`.
  - Stand: "behind" (opposite `rest.dir`) first, then the side tiles.
  - Fallback: overlap the owner's tile (`OVERLAP_DX`).
- The inputs are destinations (`Motion.rest`, which equals the server targets), not walk state. Every browser then agrees whatever its timing, and `petTo` stamped at walk start matches the rest the pet lands on.

**R-g. Rest hand-offs.**
- Walking → resting: at `t0 + duration` the pet is exactly on `petTo`. The seat pet (idle or static) or the off-seat rest painter takes over at the same tile.
- Resting → walking: `petFrom = petTileAt(...)` is the tile just drawn. The only visual step is the ±8 px overlap `dx`, which is acceptable or can be eased to 0 over the first segment.
- Sleep:
  - Seat pets keep the GAME-040 keys.
  - Off-seat sit pets use a distinct key, e.g. `petKey("spot:x,y", memberId)`, so moving between a sofa and a seat restarts the 60 s timer. Standing pets never sleep.
  - Off-seat rests go into the WalkLayer `pets` input, which also feeds `nextSince`, `petFrameKey` and `ticking`, but only when `m.walk === null`.
  - Memoise that array (see the GAME-040 nit at `RoomMap.tsx:638`).
- Painter ids: `petw:<walk.id>` and `petm:<seatId>`.

**R-h. Reduced motion.**
- No walks exist (`walk.ts:205`; `move.ts:223`), so the pet jumps with the owner and is drawn with the static `sit` frame at its rest tile.
- Off-seat pets must also skip sleep and zzz when `reduced` is on (spec `docs/spec-v1.md:2575-2576`).
- Esc skip: the pet jumps to its rest with the owner.

**R-i. Scope guard.** Nothing in `src/server/**` or `src/app/api/**`, and no fetch or storage. The reviewer can grep for these (`docs/spec-v1.md:2562-2564`).

**R-j. Split. Recommended, because the ticket is M–L and three walker paths plus a new allocator is large.**
- **GAME-041a "Pet follows walkers"**: R-a to R-e, own, remote and presence walks, walk-in and walk-out, the bridge to the seat rest, and the stand rest = "behind" (`path[len-2]`) with no allocator. Covers AC1, AC2, AC3 and AC4.
- **GAME-041b "Pets at rest away from the seat"**: the phase-2 allocator (R-f), sofa and public chair rests, off-seat sleep and zzz, and the off-seat reduced-motion draw.
- 041a alone already shows a pet beside a standing owner. Sofa pets would overlap until 041b ships.

### Risks
- **`duration` now includes `petTailMs`.** Every site that reads `t0 + duration` or `duration - tailMs` (`move.ts:92`, `157-158`, `256`, `260`; `walk.ts:232-258`; `remote.ts` `running`) must go through `walkProgress`. If one is missed, the owner slows or settles early. Mitigation: shared-helper tests, plus the existing `move.test.ts`, `ownMove.test.ts` and `remoteMove.test.ts` must stay green.
- **Owner pause.** The owner holds its end pose for 0–714 ms during the bridge. A held arrow key chains only after `petTailMs`, but that is 0 for stand ends in 041a. In 041b it is non-zero only when "behind" is taken.
- **Rest hops.** In 041b a resting off-seat pet can hop when a member with a lower id claims its tile. This is rare and deterministic.
- **Hidden pets.** The literal OQ-253 keeps pets hidden behind south-facing desks (accepted in GAME-040). The same can happen behind a 1-deep sofa's "behind" tile.
- **Render churn.** A fresh `pets` array on every render re-runs the WalkLayer effects (the existing nit). It gets worse once off-seat rests are merged in.
- **Performance.** One extra painter per walker plus masks. Re-measure `/dev/roommap-busy` with pets walking, as in GAME-040 review AC4.

### Open questions (suggested defaults)
1. **Pet tail at the end of a walk.** Should the pet bridge to its rest tile while the owner waits up to 0.7 s (R-d), or hop at the hand-off? Default: bridge. AC1 needs "ends on its rest tile" with no jump.
2. **Walk-out at the door.** Does the pet vanish with the owner one tile before the door, or does the owner wait one step for it? Default: it vanishes with the owner (no tail).
3. **Sofa or public chair rest.** Literal OQ-253 (left, right, behind, else overlap), or add the front tile? Default: literal, matching Ming's "Giữ luật cũ". Add the front tile to the OQ-253 follow-up.
4. **Stand rest after a kiosk `face` turn** (own only, `CheckinPage.tsx:538`). Default: the pet re-sits behind the new facing at once. Rare, and the turn is local only.
5. **Split as R-j?** Default: yes, 041a then 041b. 041b depends on 041a.
6. **Off-seat pets on room maps (non-check-in).** Default: the seat rest only, per `docs/spec-v1.md:2577-2578`. No change there.

No files were written.
