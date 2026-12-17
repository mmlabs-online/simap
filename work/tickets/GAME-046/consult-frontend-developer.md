# Consult — frontend-developer (GAME-046)

## Findings (how pets are drawn today)

Pets are drawn on 3 paths; a butterfly fly mode has to cover all 3.

1. **Seat rest, owner seated and present.** `buildDrawList` (`src/lib/sprites/placement.ts` ~765-819) allocates `petRests` through `seatPetRests` and `restTiles` (`pet.ts`).
   - With idle on (`isIdle`), the rest goes to `list.pets` (`idlePets`) and the WalkLayer overlay draws it.
   - With idle off (reduced motion or `idleFailed`), it goes to `petStatic` with `petOps(manifest, rest, false)` (line 818): a one-shot static draw into the row-sorted furniture loop.
   - `petOps` (`pet.ts` 142) emits `pet.shadow` plus `<prefix>.sit.<dir>` or `.sleep`; positions are `tileX*TILE + anchor + dx`.
2. **Overlay painters** (`src/lib/sprites/depth.ts`, `layerPainters`):
   - `petPainters` (88) draws a resting pet from `o.pets`, id `pet:<seatId>`, takes `isAsleep(o.since, p, now)`; asleep adds a `zzz:<seatId>` painter (kind `ambient`, unmasked) with `zzzOps`. Depth line `(rest.tileY+1)*TILE`.
   - `followPetPainter` (126) draws the pet of a walking, standing or off-seat sitting owner, id `petw:<id>`, via `petPoseOps` (`pet.ts` 171), frame from `petFrame` (walking, `pet-follow.ts`) or `petRestFrame` (static `sit` on `offSeatRests`).
   - The inner `follow()` closure (depth.ts 202-221) is the single place where walker, remote and own pets are decided; it skips the standing/off-seat rest when a matching `pets` entry exists.
   - `sortPainters` orders by `baseY`, then kind (pet 0, character 1, ambient 2), then id.
3. **Hit targets** (`src/lib/sprites/pet-hit.ts`):
   - `petTargets` derives each box from the painters' own ops, filters out `pet.shadow`, matches ids `pet:`, `petw:own`, `petw:remote:`. A pet drawn elsewhere is clicked there with no change, if the flyer's painter keeps one of those id shapes.
   - `staticPetTargets` re-calls `petOps(manifest, rest, false)` for the reduced-motion static layer (`RoomMap.tsx` ~680-682); the static path must call the same fly-aware function.

**Time and ticking:**
- `WalkLayer.tsx` runs a 50 ms `setInterval` (`IDLE_TICK_MS`) and repaints only when `timerKey` changes; `timerKey` includes `petFrameKey(pets, since, now)`.
- Today `petFrameKey` (`idle.ts` 90) yields `"a"` for an awake pet and `z<n>` on a 125 ms grid for a sleeper, so a butterfly would currently never repaint.
- `ticking` includes `pets.length > 0 && !hidden`: a hidden tab stops it, reduced motion bypasses it.
- During walks the rAF loop repaints every frame (already the case for every pet).
- `since` (sleep timer) is built in a `useLayoutEffect` from `pets`.

**Butterfly frames:** `pet.butterfly.walk.<d>.0..3`, `.sit.<d>`, `.sleep`; `petPoseOps` falls back to `sit` when a walk frame is missing.

## Recommendations (smallest diff)
- **Data:** `FLYING_PETS = new Set(["pet.butterfly"])` and `isFlyingPet(prefix)` in `pet.ts`; pure `flyOffset(now, seed)` → `{dxPx, dyPx}`.
  - Circle: `a = 2π (now/PERIOD + fnv1a(seed)/2^32)`; radius ~8 px, flattened y radius (~half); period 4000 ms; hover ~16 px above the head.
  - Phase from the owner seed so every viewer sees the same phase offset (viewers' `performance.now()` differ; acceptable, D78).
  - Wing frame `floor(now/125) % 4` with a seeded offset.
- **One new op builder** `flyOps(manifest, prefix, anchor, now, reduced)`: shadow at the floor point (owner tile + circle x offset), butterfly frame at head height. Head Y from the owner's character ops (`opsRect` top, like `box.headY` in placement.ts 800); fallback ~2 tiles above the feet. Reuse `petPoseOps` for the frame lookup.
- **Hook points (behind `isFlyingPet(prefix)`):**
  1. `petPainters`: flying → `sleeping` false, no zzz; origin = owner's tile, not the rest tile.
  2. `follow()`: a flier is always drawn from the owner's current drawn feet (`WalkFrame` x/y), never `petFrame`/`petRestFrame`; skip the `pets.some(...)` dedupe.
  3. Seat rest: the idle `pets` entry for a flier comes from the same fly builder, with the seat's chair tile as owner position.
  4. `petOps` (so `placement.ts` 818 and `staticPetTargets`): flier branch draws the still frame (`walk.<dir>.0` or `sit`, no flapping); non-fliers byte-identical.
  5. `petFrameKey`: flier → `f<floor(now/125)>` (≤ 8 fps); WalkLayer interval and `ticking` unchanged.
  6. `offSeatRests` / `restTiles`: fliers take no rest tile (exclude from allocator inputs: `placement.ts` `withPet`, `offSeatRests` `placed`). This can move other pets' tiles when a flier used to take one; say so in the plan and decision row.
  - `sleepers` / `offSeatSleepers` exclude fliers; `isAsleep` may also return false for a flier (lowest-risk guard).
- **Depth:** keep ids `pet:...` / `petw:...` (so `petTargets` works). Pets rank 0 (before the character), so a tie draws it under the owner: give the flier `baseY = ownerBaseY + 1` (or + TILE). Occluders: mask by the feet line (not the raised baseY), or no mask, so a desk in front does not cut it. DOM name tags/bubbles/overlays stay above. Check GAME-029 `top` ops vs the butterfly.
- **Hit target:** `petTargets` unchanged; `petHitBox` grows to ≥ 24 px; `PetHearts` follows `onPets` boxes. Test the rect equals the drawn frame.
- **Reduced motion:** static path via `petOps`; still position = `flyOffset` at phase 0. Check how standing/off-seat pets show under reduced motion today (overlay-only?); the flier matches existing behaviour — call it out.
- **Docs and decisions:** new decision row (amends D218 and VIS-08 for the butterfly only); VIS-08 *Following*, *Resting*, *Drawing*, *Reduced motion*; style guide 438-441.

## Tests to pin (`pet.test.ts`, `pet-follow.test.ts`, `depth.test.ts`, `idle.test.ts`, `pet-hit.test.ts`)
- `flyOffset`: periodic, radius bound, deterministic per seed, seeds differ.
- `isFlyingPet`: only `pet.butterfly`; snake, snowman, starters, `pet.u-...` false.
- Never asleep: no `.sleep` key, no `zzz:` painter with `now - since` ≫ `PET_SLEEP_MS`.
- `petFrameKey`: flier changes on 125 ms steps, not faster; non-flier output identical.
- Shadow on the floor, not raised.
- Reduced motion: one frame, same at any time.
- Non-fliers unchanged (petOps / petPoseOps / layerPainters for the other 6 pets, seated, standing, walking).
- Depth: flier sorts after its owner's painter on a tie.
- Hit: `petTargets` rect equals the flier's frame box.
- Allocation: other pets' rests with a butterfly owner (unchanged, or documented shift).

## Risks
- Leaving a flier in `offSeatSleepers` / `restingPets` would still produce `sleep` ops; guard in `isAsleep` and the painters.
- Raised `baseY` vs occluders: masking by the raised line could hide the butterfly behind furniture in front of its owner.
- Repaint cost: fine (rAF during walks already; idle tick repaints on key change, 8 fps).
- Moving click box re-renders `PetHearts` (already so for walking pets).
- Head height depends on wardrobe (hats); measure from the ops rect.
- Butterfly frames are small (7-8 px); hit box relies on the 24 px minimum.
- `petOps` in `pixel-look-preview.ts` / `characters-state.ts` is a different function with the same name; do not touch.

## Open questions
1. Hover height, radius, period (ticket defaults ~1 tile above head, 8 px, 4 s); elliptical circle OK?
2. Flier takes no rest tile at all (may move other pets' tiles)? Recommended yes.
3. Reduced motion, standing/off-seat owner: is the pet drawn at all today?
4. Is GAME-029 `top` drawn over the butterfly, and is that wanted?
5. Seated owner's head when facing away/behind a desk (`pendingBehind`): use `headY` from the seat box.
