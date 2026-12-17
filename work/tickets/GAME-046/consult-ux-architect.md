# Consult — ux-architect (GAME-046)

**Consult report for GAME-046: butterfly flying above its owner (visual behaviour)**

Read: the ticket, VIS-08 (spec lines 2756-2783), the style-guide pets section, `src/lib/sprites/pet.ts`. Not read: `WalkLayer.tsx`, `pet-hit.ts`, the owner avatar frame heights.

## Findings
- VIS-08 *Following*, *Resting*, *Drawing*, *Reduced motion* and *Room maps* all describe floor pets; the butterfly needs its own wording in each.
- *Reduced motion* says a pet shows the static `sit` frame; for the butterfly this becomes walk frame 0, still, in the air.
- `petOps` (rest/sleep) and `petPoseOps` (walk or sit at a fractional tile position plus `dx`) both draw the shadow first, then the frame, anchored at the tile's bottom centre. Lift-and-offset is easy: shadow at the ground point, body at the ground point minus a lift.
- `PET_SLEEP_MS` / `isAsleep` are the only sleep path; "never sleeps" is one guard on the flying-pet set.
- Butterfly walk frames are 7-8 px tall in a 16x16 cell; the style guide's "flutters low above the floor" (GAME-044) must change.
- VIS-08 *Drawing* says pets are not clickable, but GAME-042 added hearts on click; keep GAME-042 working at the drawn position.

## Recommendations (concrete defaults)
1. **Data.** One `FLYING_PET_KEYS` set (only `butterfly`) with `isFlyingPet(prefix)` in `pet.ts` or a small `pet-fly.ts`; a separate `flyingPetOps(...)`. Other 6 pets' builder output stays byte-identical; callers (WalkLayer, paint, pet-hit) branch on `isFlyingPet`.
2. **Anchor.** The owner's drawn feet position (walk position + `dx` while walking, the seat position when seated). No rest tile (OQ-253), no one-tile-behind follow: no lag, no path logic.
3. **Height.** The owner's real drawn sprite height (standing or seated) + 10-12 px clearance above the head, not a constant. "About one tile" (16 px) above the head looks detached on a 16 px-tile map.
4. **Circle.** Ellipse, radius 8 px horizontal, 4 px vertical (perspective), period 4000 ms. Position `(cx + 8 cos a, cy + 4 sin a)`, rounded to whole px, stepped on the 8 fps ambient tick (125 ms): 32 steps per loop, ~1.6 px each.
5. **Wings.** Cycle walk frames 0..3, one per ambient tick.
6. **Facing.** `e` frames only, flipped by the sign of horizontal travel (`sin a`).
7. **Shadow.** `pet.shadow` on the floor at the owner's feet y, x following the butterfly's x; not lifted.
8. **Depth.** Sort with the owner's row at key +0.5: above the owner and the owner's-row furniture, below the next row. Name tags, bubbles, seat overlays, VIS-05 tint stay above. Not a top overlay.
9. **Reduced motion.** Walk frame 0 at the top of the ellipse (centre x, top y), no flap, no circle; shadow kept; no zzz.
10. **Phase.** Deterministic: `a = 2π (tMs + hash(ownerKey) mod 4000) / 4000`, `tMs` from a shared absolute clock (e.g. `Date.now()`, injected), so every viewer sees the same circle and owners are out of step.
11. **Several butterflies.** Vary the radius per owner deterministically (7-9 px) and alternate direction by a hash bit; no collision avoidance (VIS-08 lets pets overlap).
12. **Click target.** `pet-hit.ts` returns a 16x16 box centred on the drawn position at the current tick; the owner's own target stays on top where they overlap.
13. **Docs.** Update VIS-08 *Following*, *Resting*, *Drawing*, *Reduced motion*, *Room maps* (the butterfly flapping and circling on room maps is an exception to "no follow animation outside the check-in view"); style guide lines 438-444; a decision row amending D218.

## Risks
- The butterfly can overlap the owner's name tag (cosmetic; tags draw above).
- A constant lift looks wrong for tall hats or seated poses; derive it from the owner's frame.
- `Date.now()` makes tests flaky unless `tMs` is injected.
- A seated owner has no rest tile now; confirm the depth key puts the butterfly above the desk of the owner's row.
- Shared rest and follow code is a regression risk; keep the change behind `isFlyingPet` and test other pets' ops unchanged.

## Open questions
- 10-12 px clearance above the head instead of "about one tile"?
- A true circle (8, 8) or the flattened ellipse (8, 4)?
- The owner's real avatar frame height in px, seated and standing (not checked).
