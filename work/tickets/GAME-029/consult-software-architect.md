# GAME-029 consult — software-architect (2026-12-07)

### Findings (current code on main)
1. `paintWalkers` (`src/ui/roomlayout/paint.ts:242`) draws painters in the order given. `eraseMask` (`:217`) uses `destination-out` on the whole overlay canvas, so each mask also erases anything drawn before it: other characters and ambient pulses. `WalkLayer.tsx:109-125` relies on a fixed order (idle, then ambient, then walks, then own), and the comment at `:111` already works around that erase. Walkers and the own character get **no mask** today.
2. Only one occlusion case is modelled: a seated character facing south behind its own desk (`IdleSeat.mask` = that desk's `groupOps`, `placement.ts:799`). `DrawOp` has no depth key, so the painter cannot tell which furniture sits in front of a character.
3. The static canvas still holds things a walker can stand behind:
   - seated characters that are not idle (reduced motion, idle failed, not in the presence view; `placement.ts:801`);
   - wall tops and sofas;
   - the `screen` and `outline` overlay ops (D150 "mine" outline).

   Masks can only reveal what is on the static canvas. The `outline` stroke would therefore end up *under* a walker, which breaks AC3 ("seat overlays stay above").
4. Away look: `RoomMap.tsx:212-218` adds the own seat to `hidden`. `drawPresence` then turns it into `"away"`, which shows no character, **monitor off** and no pulse. `SeatOverlay` gets the raw `presence`, so the tag stays at the seat. Both are the opposite of AC2.
5. The time tint, `SeatOverlay` tags and bubbles are HTML above `WalkLayer`, so their order is already right. Only the *following* tag and bubble are new.

### Recommendations
- **R-a (AC1, R1): pure depth model in lib.** Have `buildDrawList` also return an `occluders` list: `{ op, baseY }`, where `baseY` is the bottom pixel row of the item's footprint (walls, furniture, devices, and static character ops). Floor and shadow ops never occlude.
  - Add a pure `masksFor(occluders, feetY, rect)` in `src/lib/sprites/`: it picks ops with `baseY > feetY` whose rect intersects the character's rect. This gives the unit tests the ticket asks for.
  - Do not add depth to `DrawOp` itself. That would reach every consumer and all paint tests.
- **R-b (AC1, AC3): one sorted painter list.** Put every character (idle seats, walks, own) and every ambient item in a single list sorted by `baseY`. At equal depth, characters come before ambient, so a pulse on a desk that a south-facing sitter's mask erased is drawn again after it.
  - Painting back to front with "draw, then erase the occluders in front of it" is correct: whatever a later mask erases is also in front of the characters drawn earlier.
  - Keep `IdleSeat.mask` for now, or derive it from R-a under snapshot tests. Unifying it changes how the idle seats look.
- **R-c (AC3): outline above characters.** Move the `outline` op off the static canvas onto the top layer. Erasing its box would erase the character inside it, so erasing is not an option. A small HTML or CSS outline in `SeatOverlay` is simplest.
- **R-d (AC2): new drawn state for the own seat when it is empty.** Add a state such as `"vacant"` (or a separate `offSeat` set) next to `"away"`: no character, chair drawn, monitor and pulse on. Use it only for the own seat. Seats hidden by other members' walk-in (PRE-07) stay `"away"`.
  - `SeatOverlay` hides the tag and bubble at a vacant seat.
  - Add a `FollowTag` element. Position it with a ref and `transform` from the per-frame callback that already exists (`followOwn` / `onOwnFrame`). Do not use React state per frame.
- **R-e (AC4): measure before optimising.** Record frame time first (8 walkers, ambient, large room, 1× and 2×, snow on per SHL-06). Build the dirty-rect repaint only if the bar is missed.
  - Dirty rects are not compatible with the global `destination-out` unless every painter that intersects the rect is replayed, clipped, in depth order. That is a lot of complexity.
  - Keep `MAX_WALKERS = 8` (the VIS-05 bar is defined at 8).

### Split
Yes, split:
- **GAME-029.1, drawing:** R-a, R-b, R-c; AC1, AC3; baseline measurement for AC4.
- **GAME-029.2, away look and follow:** R-d; AC2.

Perf work (dirty rect) becomes a follow-up only if .1's measurement misses VIS-05. Both parts touch `paint.ts` and `RoomMap`, but the concerns are separate, and .1 alone already meets the spec's main *Drawing* criterion (`docs/spec-v1.md:1562`).

### Risks
- Clipping artefacts: furniture wider than its tile (sofa arms, plants, custom images) erases a neighbouring character beside it. Custom images and placeholders erase their whole box, not their silhouette. This will be most visible with custom items (D151).
- Walkers between rows (fractional `y`): use the feet pixel, not the rounded tile, or the character pops behind or in front of a desk mid-step.
- Per-frame mask cost: every walker erases several occluders, with tinted frames. Check that `tintedFrame` is cached.
- The tag that follows the character must stay keyboard-reachable while it moves (open tags are buttons).

### Open questions
1. AC2 covers only the own seat until GAME-032. Is that correct?
2. While walking to or from the seat, should the seat already look vacant (monitor on), or only once the character is off the seat?
3. Should the following tag be the same interactive control as the seat tag, or display-only while the character is off the seat?
4. Do wall tops occlude by the wall tile's base row? (This needs checking against how walls are laid out in `ordered`.)

Files: `src/ui/roomlayout/paint.ts`, `src/ui/roomlayout/WalkLayer.tsx`, `src/ui/roomlayout/RoomMap.tsx`, `src/lib/sprites/placement.ts`, `src/lib/sprites/walk.ts`, `src/lib/sprites/idle.ts`.
