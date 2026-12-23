## SIM-275 UX/choreography consult

All pixel figures for the art are my estimates from viewing the PNGs and SIM-273 screenshots. Nothing was measured or run.

### Findings
1. **The pets cannot touch today, for two reasons.**
   - `revealPose` puts the loser at -8 on step 10, the hit itself (`/home/user/simap/src/lib/sprites/arena-painters.ts:82`).
   - Frames have transparent margins: about 1-3 px a side on 16 px pets and 5-8 px on 32 px pets. So the "two 32 px boxes touch at 16" rule still leaves a visible gap.
   - The travel needed is about 16 to 40 room px, depending on the pair. Frame width alone is not enough, and uploaded art can have any margin.
2. **Headroom for jumps is small.** The DOM pills end at footprint y -4 and sit above the canvas. A 48 px pet has only about 7 px of room. At zoom 0.4 the pills span the whole arena width.
3. **The shadow already stays on the floor** (`inBox` subtracts lift from the body only).
4. **Depth today is by id**, so the right pet is always on top (`sortPainters`, `depth.ts:193`).

### Recommendations

**R1. Contact from opaque pixels** (AC3).
- For each drawn frame, take the front-most opaque column per row. Compute it in the UI from the loaded sheet (bundled and uploaded alike), cache it, and pass it into the stage, so `src/lib` stays pure.
- `D(lift)` is the smallest forward travel at which the two silhouettes overlap by 1 px in any shared row, using both pets' current lifts.
- Fallback when pixels cannot be read: inset 2 px (16 wide) or 6 px (32 wide).
- At every step, clamp the attacker: `x = min(table x, D(lift) for that step)`. The pets then never interpenetrate, and no face is covered in mid-jump.
- At the hit, require at least 4 shared rows. If a hovering flier and a low pet share fewer, lower the flier's hover or the attacker's lift until they do.

**R2. Choreography** (AC1, AC4).
- x: positive is toward the other pet. y: positive is up, added to any hover. `D` is from R1; round every fraction to whole px.
- `w` is the walk frame (a flier keeps its wing clock). "turn" means mirrored to face away.
- Steps 0-3 are rest for all styles, while the hands travel.

| Step (ms) | A Headbutt (long run-up, flat) | B Pounce (high arc) | C Double hit (tap, then hit) | D Spin (turning, rear hit) | Loser (all styles) |
|---|---|---|---|---|---|
| 4 (500) | -4,0 w1 | -2,0 w0 | -4,0 w0 | 0,0 w0 turn | rest |
| 5 (625) | -6,0 w3 | -3,0 w0 | D/4,0 w1 | -3,0 w1 turn | rest |
| 6 (750) | -8,0 w0 | -4,0 w0 (crouch) | 5D/8,0 w3 | D/8,4 w1 | rest |
| 7 (875) | -8,0 w0 (hold) | D/4,12 w1 | D,0 w2 (tap) | D/4,6 w2 | C only: -2,0 |
| 8 (1000) | D/4,0 w1 | D/2,18 w1 | D-10,0 w0 | D/2,4 w3 turn | C only: -2,0; others rest |
| 9 (1125) | 5D/8,0 w3 | 3D/4,16 w1 | D-12,0 w0 | 3D/4,2 w0 | rest |
| **10 (1250) hit** | **D,0 w2** | **D,8 w1** | **D,0 w2** | **D,0 w0 turn** | **0,0 (contact)** |
| 11 (1375) | D,0 w2 (push on) | 3D/4,10 w1 | D-4,0 w2 | D-4,0 w0 turn | -K/2, up 10 |
| 12 (1500) | D/2,0 w3 | D/2,4 w3 | D/2,0 w3 | D/2,0 w3 | -K, 0 (lands) |
| 13 (1625) | D/4,0 w1 | D/4,0 w1 | D/4,0 w1 | D/4,0 w1 | -K/2, up 2, w1 |
| 14+ (1750) | rest | rest | rest | rest | rest |

- **Contact must be on step 10.** The loser leaves only on step 11; the heart and "-1" still change at step 10.
- **Throw distance:** `K = min(12, the loser's opaque back edge at rest)`, so it stays inside the footprint.
- **Lift cap**, for both pets: `y = min(table y, max(0, 45 - artHeight + min(4, arena.y)))`. This keeps art under the pills and unclipped on the top row. A 48 px pet gets only a small hop in B; that is acceptable.
- **Spin:** the D(lift) of a turned attacker uses its rear profile. It is the weakest style at phone zoom. If it does not read at 390 px, replace it with two hops: (D/4,10), (D/2,0), (3D/4,10), (D,0) on steps 7-10.
- **Dash past and back: do not do it.** Passing through hides a face, and a jump over a 48 px pet does not fit under the hearts.

**R3. Tie** (AC4). One fixed move, no style. Both use the same timing:

| Steps | Each pet |
|---|---|
| 4-7 | -4 |
| 8 | about D/6 |
| 9 | about D/3 |
| 10 | contact; the two travels add up to D (ceil and floor of D/2) |
| 11 | -4 from rest, up 6 |
| 12 | -6, down |
| 13 | -3 |
| 14 | rest |

**R4. Missed choice** (AC4). The one who chose uses the round's style against a still pet, and the loser column applies. If both missed, nothing moves and there is no spark.

**R5. Style choice** (AC1, AC2).
- `s1 = hash(matchId:1) % 4`, then `s(n) = (s(n-1) + 1 + hash(matchId:n) % 3) % 4`.
- This never repeats in a row, is the same for late and other viewers, and ignores the moves. The reveal needs the match id and round number.
- Ties and both-missed rounds still advance the sequence.

**R6. Impact spark** (AC6).
- **Shape:** paper blocks with a 1 px ink outline.
  - Step 10: a 4x4 centre with four 2x2 diagonal ticks, 10x10 overall.
  - Step 11: the four ticks only, moved out to 14x14.
  - Step 12: gone.
- It appears once and grows once, so nothing flashes. No red, no debris.
- **Place:** x is the contact column. The centre is 6 px above the shorter pet's art top (clamped to y >= 2), never on the contact row, so it covers no small pet's face. On a tall pair check that it does not sit on an eye; move it up to the clamp if it does.
- Draw it over both pets. It is absent with reduced motion.

**R7. Depth and covering** (AC3, AC5).
- Order: hands, then the loser (or right pet on a tie), then the attacker, then the spark. Today's ids cannot express this, so use role-based ids.
- A jump may cover the arena art, ropes and hands. The DOM hearts and board stay on top; the lift cap keeps faces out from under them.
- The shadow follows x only and stays on the floor. No size change is needed.

**R8. Deciding hit** (AC4, AC5).
- Use the same throw. The loser is back in its place by 1750 and switches to `sleep` at 2000, with no special case and nothing extra for late viewers.
- Do not leave it lying at -K. A late viewer would see a different spot.
- A losing Butterfly drops from its 6 px hover at 2000, as today.

**R9. Repaint cap** (AC7).
- At most **15 distinct frames per reveal** (steps 0-3 for the hands, then 4-14), excluding wing ticks. Today's cap is 10.
- The frame key needs x, y, frame, turn and spark for both pets. `REST_STEP` becomes 14.

**R10. Spec text** (GAM-11 *The fight*). Say: one of four attacks per round, unrelated to the move and the same for everyone; the pets touch with a small spark; the loser is thrown up and back; a tie bumps and bounces; reduced motion shows none of it.

### Risks
- Without measured silhouettes, "touch for every pairing" fails for large or uploaded pets. This is the main cost of the ticket.
- A sparse upload (stray pixels, a long tail) touches at whatever pixel sticks out furthest. That is acceptable.
- At zoom 0.4 a 16 px pet is about 6 css px. Spin, spark and walk frames will barely read; only travel and height will.
- For two 48 px pets, B looks close to A because of the lift cap. Check this pair first in the GIF.
- The overlay must tolerate pixel reads failing (the fallback insets in R1).

### Open questions
- None for Ming. For the plan: whether silhouettes are read at runtime (recommended, covers uploads) or packed into the manifest for bundled pets, which would still need the runtime path for uploads.

Relevant files:
- `/home/user/simap/src/lib/sprites/arena-painters.ts`
- `/home/user/simap/src/lib/sprites/arena.ts`
- `/home/user/simap/src/lib/sprites/arena-board.ts`
- `/home/user/simap/src/lib/sprites/depth.ts`
- `/home/user/simap/src/app/dev/pet-battle/MapDemo.tsx` (its `upload` pets are 16 px only; add a sparse or wide-margin one)
