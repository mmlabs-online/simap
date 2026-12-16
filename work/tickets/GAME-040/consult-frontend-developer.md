# Consult — frontend-developer — GAME-040 (2026-12-16)

GAME-040 consult (frontend/lib). Read-only. Read: the ticket, spec VIS-08/OQ-253/254, depth.ts, idle.ts, ambient.ts, placement.ts (draw-list parts), WalkLayer.tsx, RoomMap.tsx (art flags), walk-path.ts and the office.json pet frames.

## Findings
1. Two draw paths exist, and pets need both.
   - Presence view with motion allowed (`idleOn`): present seats become `DrawList.idle` (IdleSeat). WalkLayer draws them on the overlay canvas through `layerPainters` -> `sortPainters`.
   - Reduced motion, overlay failure, or no presence view: `idleOn` is false, so `buildDrawList` emits the seated character as static ops (placement.ts ~871-889). The static ops get `occludeSeated` entries when `art.depth` is on.
   - Spec says reduced motion shows a static `sit` pet at its resting tile. So the pet must also be a static op in `placement.ts` when `art.idle` is off but pets are on. Putting pets only in `idle.ts` would lose them under reduced motion.
2. `IdleSeat` and the `DepthPainter` kind.
   - `IdleSeat` carries `look`, `mode`, `dir`, `x`/`y` (chair tile in px), `seed`, `mask`. It has no pet and no rest tile.
   - `DepthPainter.kind` is only "character" | "ambient". `sortPainters` ranks character 0, ambient 1, then id.
   - A pet on the same `baseY` as its owner must sort deterministically. Recommended: add kind "pet" with rank between character and ambient, or place the pet just before its owner on a tie (see Recommendation 3).
3. `SeatView.pet` ("pet.<key>") reaches `seatViews[s.id]` in `buildDrawList` (`view = seatViews[s.id]`). `isPetDrawKey` already validates it in map-view.ts:138, so use only `view.pet`.
   - Frames are `${view.pet}.sit.<d>`, `.walk.<d>.<n>`, `.sleep`, and `pet.shadow`.
   - The atlas has pet frames (135 pet/shadow matches in office.json). All are 16x16 with anchor [8,16], so feet are bottom-centre of a 16 px cell.
   - `sleep` is not centred, per GAME-038. Draw it with a per-frame offset constant in `pet.ts`; the frame data has no offset field.
   - `w` is mirrored from `e`. Check how `character.ts` and `frame-key.ts` mirror (a `flip` on a frame op?) and reuse that for the pet sit frame when the pet faces west. Check whether the DrawOp frame type supports flip.
4. Free tiles come from `walkGrid(layout, specs, shapes)` in `walk-path.ts`.
   - `.free` is 1 for in-room tiles that are not blocked and not a seat spot.
   - `.spots[seatId]` gives the chair or standing tile and its `dir`.
   - `.sitSpots` gives public chair and sofa sit spots (blocked, but they are sit destinations).
   - `buildDrawList` receives `specs`, so it can build the grid once per layout. Memoise it, because `buildDrawList` reruns on presence changes. Free tiles are layout-only.
   - Do NOT use the occupant-dependent `blocked`.
5. Reduced motion for the overlay. `ambientOn` and `idleOn` both turn off under reduced motion, which is correct. Static pets must not depend on `now`.
6. Layout editor. The editor is a path where `presenceView` is undefined, so `art.depth`, `art.idle` and `art.presence` are off. Add an explicit `art.pets` flag (or reuse `presence !== undefined`) that is false in the editor and in thumbnails (`room-thumb.ts`). Check `room-thumb.ts` and the golden harness so they pass no pets.
7. Performance (VIS-05).
   - `WalkLayer` ticks every `IDLE_TICK_MS` = 50 ms but repaints only when `timerKey` changes. Pet sleep frames and zzz must join `timerKey` (extend `idleFrameKey` or add `petFrameKey`) and be quantised to the 125 ms `AMBIENT_TICK_MS` grid.
   - `ticking` is `idleTicking || ambientTicking || waves`. A room with pets must also tick for zzz or sleep changes. Idle seats already imply `idle.length > 0`, so ticking is covered. A pet-only static room does not tick.
   - The sleep-state transition (seated for more than 60 s) must be part of the key, so there is exactly one repaint at the transition.
   - Pets do not count toward `MAX_WALKERS` (walk.ts:25). One extra small sprite per seated member, plus a shadow, is cheap. The zzz is code-drawn: 2-3 small ops or a text-like pixel glyph on the same 125 ms clock. Use pixel-grid ops, not canvas `fillText`.

## Recommendations
1. New pure `src/lib/sprites/pet.ts`:
   - `restTile(seatSpot, dir, grid, taken)`: candidates left, right, then behind, in the chair's facing frame, per OQ-253. Take the first tile that is `free`, in the room, and not in `taken`. Otherwise return an overlap fallback at the chair tile with an 8 px sideways offset away from the desk.
   - `placePets(members sorted by member id)`: the loop adds each chosen tile to `taken`.
   - Use a stable sort key. Seats in a SeatView may lack a member id; check what `view` exposes (avatarSeed? member id?). If only `avatarSeed` is available, document that the order is by it and confirm every browser sees the same set (open question 1).
   - Handle a desk-only standing spot (same rule), and public sit spots (same order around the spot).
   - Export the sleep helpers `sleepDue(sinceMs, now, delay=60000)` and `zzzFrame(now)`, quantised to 125 ms.
   - Export a rendering helper `petOps(manifest, key, state: "sit"|"sleep", dir, tile, offset)`.
   - Unit tests: free, blocked and shared tiles; overlap fallback; id-order determinism; each edge (the room boundary, a tile that is a seat spot).
2. `placement.ts`: add `art.pets?: boolean` (set only in the presence views, not in the editor or thumbnail) and a `pets` return field only when enabled.
   - Compute the pet rest tile from the `walkGrid` of `layout`+`specs`+`shapes`, member order from the seats.
   - Static: if `!art.idle`, emit the pet's `sit` frame (and shadow) as ops on the character layer. Register it in `occluders` (when `art.depth`) with `baseY` of its tile row so walkers pass behind it correctly.
   - Idle: return `pets: PetSeat[]` (frame prefix, tile x/y px, seatId, dir, mask) for the overlay. Goldens: with no pets in `seatViews`, the output must be byte-identical (gate on `view.pet`). Add one new golden or placement test for a pet.
   - Include the pet in `bounds`, as the character already is.
3. `depth.ts`: add `petPainter(manifest, id, pet, now, sleeping, occluders)` returning a `DepthPainter` with `kind: "pet"`, `baseY = (tileY + 1) * TILE`, and `mask = masksFor(occluders, baseY, rect)` like `characterPainter`.
   - Extend `layerPainters` with `pets` and a `petSince` map.
   - Extend `sortPainters`' rank so a pet sorts consistently: before characters on a tie when it is behind or beside, in front for an overlap fallback, or keep one deterministic rule and test it.
   - Tests in `depth.test.ts`: the pet is behind a desk below it, in front of an item above it, the same tile row against the owner, and a mask on overlap.
4. Sleep timer (client-local, OQ-254):
   - Track `seatedSince[seatId]` in a ref in `RoomMap`/`WalkLayer` with `performance.now()`. Start when a seat is first drawn present and seated; reset on presence change to not present; pure `nextSince(prev, present, now)` for tests.
   - Counted from page load, never persisted, never sent (D78). Named constant `PET_SLEEP_MS = 60_000`.
   - Pass `sleeping` into `layerPainters`; fold `sleeping|zzzFrame` into `timerKey`.
5. Reduced motion: no timer, no zzz, static `sit` only, drawn through the static path.
6. Interaction and accessibility:
   - The overlay canvas is already `aria-hidden` and `pointer-events-none`, which satisfies "not clickable" (clicks fall to the seat). The static ops are drawn in the layer canvas, which is also non-interactive, so add no buttons.
   - Do not add pets to the live-region text. Verify the live-region builder reads `SeatView`, not `pets`.
7. Layers (R1): `pet.ts` and the new `placement`/`depth` code stay in `src/lib` and import only lib. The UI passes `isPetDrawKey` output through unchanged. Zzz needs no copy string.
8. Tests (R5): pet.test.ts, depth.test.ts, idle.test.ts (if `idleFrameKey` changes), placement.test.ts (pet static and idle; the editor gets none), and the golden unchanged. No new commands expected.

## Risks
- Pets only through the idle overlay would vanish under reduced motion, so cover both paths (Finding 1).
- Determinism: the rest tile depends on the set of present members and their order. A browser that sees a different set (a member joining mid-session, or an away member who is hidden) shifts other pets' tiles. Compute over ALL seats with a pet and a present-or-seated member, not just the drawn ones, so that "walking in as away" (`hidden`/`vacant` sets in RoomMap) does not change layout. Decide which presence states count (open question 2).
- `walkGrid` blocks and `free` ignore items the occluder list contains but whose spec is missing (`spec === null` is skipped). A pet might then be placed on an unknown item. Accept, as characters already do.
- The overlap fallback (8 px sideways) can sit under the desk and look hidden; the spec accepts this. Check that the mask (`masksFor`) handles it.
- A chair tile mid-walk: owners walking in (own/remote motions) are not static seats. GAME-041 owns follow; GAME-040 must draw nothing for pets while their owner walks. The pet appears when the owner settles, not at the walk start, and does not flash.
- The sleep frame is off-centre: needs a verified offset per pet key, not a guess. Check all 4 pets' sleep frames visually (`pnpm sprites:contact`).
- Golden harness: `placement.golden-harness.ts` must stay unchanged without pets; run `pnpm test` for the goldens.
- Bundle and perf: the shadow is a second op per pet; fine at 8 walkers plus pets, but test a room of 30+ seats with pets (the overlay repaints the full canvas, so the cost is in the repaint count, which the key keeps low).

## Open questions
1. Member order: does `SeatView` expose a member id (or something stable and identical across viewers) for the "member-id order" in OQ-253? If only `avatarSeed`, is sorting by it acceptable? (Check `src/lib/sprites/seat-view.ts` and the layout payload.)
2. Which presence states get a pet: only "present" and seated, or also the own character while it sits in a non-synced state, and the own and remote characters seated via motion (`seatLook`) in the check-in map?
3. Should the check-in map (own and remote motions) and static room maps share one pet module call? GAME-041 will extend it; confirm GAME-040 covers only the seated resting pet and that the standing rest ("pet sits on the tile behind when the owner stands still", spec Resting) is deferred to GAME-041 with follow. The ticket scope lists "stand rest" in `pet.ts`, so confirm standing rest applies only to desk-only seats and idle standing for GAME-040.
4. Zzz glyph: confirm it is code-drawn pixel ops in the overlay (3 frames on the 125 ms clock), drawn above furniture but below name tags and bubbles (the `top` list).
5. Is the `pet.shadow` frame drawn under every pet pose, including `sleep`, and at which offset?
