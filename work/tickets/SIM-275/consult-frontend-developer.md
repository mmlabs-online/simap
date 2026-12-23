## SIM-275 frontend consult (read-only, nothing run)

Paths are under `/home/user/simap/`. Pixel widths quoted from the PNGs are by eye. Hash and geometry points are from reading the code.

### Findings

**1. Contact and width**
- The painter knows only the cell: the `SpriteFrame` w/h/anchor from the manifest. It has no alpha information (`src/lib/sprites/arena-painters.ts:118-127`, `inBox`).
- Bundled cells are not all 32 px. Cat, shiba, butterfly and snowman are 16x16; chibi_girl and magician are 32x48. Uploads are 16x16 cells anchored `[8,16]` (`src/lib/sprites/wardrobe-sheet-frames.ts:48-58`).
- All of them have transparent margins (the magician's visible art is roughly 20 of 32 px). So today even two large pets do not visibly touch, although the test says gap 0 (`arena-painters.test.ts:312-316`).
- Uploads arrive as a separate image in `atlas.sources` (`src/ui/roomlayout/frame-source.ts:7-30`, a same-origin blob URL, so its pixels are readable). Empty cells are omitted and `petPoseOps` falls back to `sit.e` (`pet.ts:193-203`). A sheet that is not loaded draws nothing.
- Today step 10 is both "full lunge held" and "loser already at -8" (`arena-painters.ts:81-89`). At the hit instant there is an 8 px gap. Contact must be drawn with the loser still at rest, and the throw must start after it.

**2. Offsets, order, masks**
- `inBox` lifts the body only and the shadow stays on the floor (`:126`). Only the right pet's body is flipped (`:152-154`).
- Every arena painter has the same `baseY`, so the id decides order: `arena:fx:*`, `arena:left`, `arena:right` (`depth.ts:193-200`). The right pet is always on top, so a left pet that hops onto the loser would be drawn behind it. Each shadow is painted with its body, so the upper painter's shadow lands on the other pet.
- Masks come from each painter's moved union rect (`:220-222`), so a pet that leaves its box is still masked correctly.
- There are no dirty rects. `paintWalkers` clears the whole canvas (`src/ui/roomlayout/paint.ts:325`).
- Headroom: a 48 px pet starts at y -3 and the art headroom ends at -16 (`arena.ts:20`), so its lift is at most 13.
- The heart pills are DOM above the canvas, with their bottom at `arena.y - 4` (`arena-board.ts:58`), 18 css px high, and they span almost the whole width. A large pet lifted more than about 1 px goes under them. A 16 px pet can rise about 32 px freely.

**3. Style hash pitfall**
- `fnv1a` (`avatar.ts:26-33`) has a linear lowest bit: `hash % 2` of strings differing only in the round digit alternates strictly. A "previous + 1 + (h % 2)" rule over 3 styles would then only ever show 2 styles in a match.
- `h >>> 16` of `id:no` is also poor, because the last byte barely reaches the middle bits.

**4. Frame key**
- `arenaFrameKey` has no manifest (`:103-115`). It must be built from the symbolic pose (style, reach, lift, frame, impact), not from pixels.
- WalkLayer checks the key every 50 ms (`IDLE_TICK_MS`, `idle.ts:15`; `WalkLayer.tsx:342-352`).

**5. Spark**
- `PixelOp` has two tones, ink and paper.
- `SPARK_PETS` (`arena-painters.ts:39-44`) is the extra squares around the hand (OQ-354). It is unrelated to an impact spark.

### Recommendations

**R1. Measure the drawn pixels at runtime (AC3).** One path covers bundled and uploaded pets, with no table to maintain and no atlas format change.
- In lib, a pure `frontProfile(rgba, w, h)` returns, per row, `rightmostOpaqueX + 1 - w/2`, or null for an empty row. Frames face east, and mirroring keeps this value for the right pet.
- In ui, read it with `getImageData` from `frameSource(atlas, key)` and cache per image and key.
- Pass it as an optional `front?(key)` through `layerPainters` to `arenaPainters` (`depth.ts:254-262`).
- Measure the union of `walk.e.0-3`, or `sit.e` if there are none, so the distance does not jitter with wing or walk frames.
- Gap = `48 - max over overlapping rows of (frontA[y - liftA] + frontB[y - liftB])`, then overlap 1 px. Rows matter because a hat brim and a low snout are at different heights, and the butterfly hovers 6 px.
- Fallback for an unreadable canvas or no overlapping rows: assume visible width = 3/4 of the cell (front = 3w/8).
- For comparison, a static table for the 19 `PET_IDS` plus alpha bounds from `presentCells` for uploads is purer but is two paths plus a guard test.

**R2. Geometry.**
- Attacker travel = the whole gap (likely about 30-36 px for two 16 px pets against 16 today); on a tie each travels half, rounding so they still meet.
- Sequence: contact at step 9 and held through 10 (1250, hearts and spark), throw at 11-13, everyone at rest by 15.
- The loser goes back at most 8 (the box starts 8 px in) with a lift of about 6.
- Clamp every body top to at least `rect.y - ARENA_HEADROOM`.

**R3. Styles (AC1, AC3).**
- Headbutt: short pull-back, straight in.
- Charge: longer pull-back (at most 8 for a 32 px pet), two-step dash, skid back.
- Hop: arc up and come down against the loser's front, not on top of it. Lift about 12-16 for 16 px pets and at most about 8 for 48 px pets.
- Do not do a literal "dash past" or "land on head". Passing through covers a face and large pets have no headroom. Confirm this against the ticket's examples.

**R4. Paint order.**
- Give the attacker `baseY + 0.25` while it is out of its box, as `flyPainters` does with +0.5 (`depth.ts:184`), and still compute its mask from the arena's `baseY`.
- Draw the shadows as their own painters below both bodies, or accept the overlap only if a screenshot shows it is harmless.
- The hands stay behind the pets.

**R5. Style function (AC2).** Pure, in `src/lib/pet-battle/`:
```
pick(n) = fmix32(fnv1a(`${n}:${battleId}`))          // murmur finalizer
s1 = pick(1) % N
sn = (s(n-1) + 1 + pick(n) % (N - 1)) % N
```
- It loops from 1 to `last.no` (at most 10), so it needs no history, never repeats back to back, and is the same after a reload, on late arrival and on every device.
- `arenaStageOf` sets `reveal = { moves, t0, style }` from `scene.battleId` and `last.no` (`useArenaScene.ts:76`). Nothing goes into the API or the scene key.
- Test over many ids that every style appears.

**R6. Pose storage (AC7).** One small table per style for the attacker, keyed by step: `{ reach: 0..1 of the travel, lift, frame }`, with reach below 0 meaning a pull-back in px. One shared thrown-loser table and one tie table. `revealPose(step, moves, style)` stays pure and symbolic; only the painter turns reach into px. A new style is then one table row set, and the tests iterate the tables.

**R7. Repaint cap.** Name **12** per reveal without fliers (today 10), for all styles and all 16 move pairs.
- The budget is 4 hand steps (0-3), 1 pull-back and up to 7 distinct poses across steps 7-13; step 14 returns to the rest key.
- Each extra repaint is one full overlay clear and redraw, so at most 2 more per 2 s reveal. It costs nothing extra while a walk runs, because that already repaints by rAF.
- Fliers add wing-clock repaints (8 per second, not aligned), as they do today.

**R8. Impact spark.** Call it `impact` to avoid confusion with `SPARK_PETS`, and leave the hand extras as they are.
- A 7x7 four-point star, ink with a paper outline, painter id `arena:spark` (sorts after both pets), shown on steps 10-11 only, once, not blinking.
- Place it at the contact x, just above the highest touching row so it does not cover an eye. None when both missed, and none with reduced motion.

**R9. Tests that change on purpose** (`arena-painters.test.ts`)
- `:225-236` cap 10 becomes 12, per style.
- `:269-279` pose values.
- `:281-296` step table.
- `:298-317` "never overlap" becomes "visible pixels touch, at most 1 px overlap" and recoil bounds; frame rects will now overlap.
- `:319-333` hands: a hopping 16 px pet enters the hands' band, so assert at rest or with front-drawn pets.
- `:344-354` travel distances.
- `useArenaScene.test.ts:32` `toEqual({ moves, t0 })` gains `style`.

**Must stay unchanged:** place and mirroring (`:45-70`), butterfly hover and sleep, upload fallback, loser, depth order at rest (`:127-173`), effects (`:175-212`), constant and reduced-motion frame keys (`:238-248`, `:335-342`), `keepT0`, `arena-scene.test.ts`, `arena-board.test.ts`, `ArenaBoard.test.tsx`.

**New tests:**
- Contact for every pair of bundled pets from the real art (decode with `scripts/sprites/png.mjs`), both sides, every style, plus a synthetic upload with wide margins and the fallback.
- Body within the arena in x and the headroom in y at every step.
- Style is stable, never repeats, and uses all styles.

**R10. Demo** (`src/app/dev/pet-battle/{page.tsx,MapDemo.tsx}`)
- `&style=headbutt|charge|hop|all`. No production override is needed: the demo searches `fight-${loop}-${k}` for an id whose round 1 gives the wanted style, replacing the id at `MapDemo.tsx:253`.
- `&pets=<a>,<b>` accepting any `PET_IDS` value or `upload`, so small against large works from both sides; the four presets are same-class pairs.
- The demo upload sheet already has margins (10 of 16 wide, `MapDemo.tsx:55`).
- GIF: `?state=map-fight&style=all&pets=cat_black,magician&moves=attack-special&zoom=3`, then the reverse pair and `guard-guard`.

### Risks
- A measured travel of 30+ px moves a small pet well across the arena. At zoom 0.4 to 1 check it against the hands and the heart pills.
- The visible touch depends on a canvas read. jsdom has none, so test the profile function and the painter with injected profiles, and check the ui wiring in a browser.
- Large pets have little visible difference between styles vertically, so the styles must differ horizontally and in timing.
- Canvas and DOM hearts can differ by up to about 50 ms, as today.
- On a top-row arena, check that the canvas bounds include the 16 px headroom, or a hop is clipped.

### Open questions
1. Is it acceptable that "jump onto" becomes a hop into the front, and "dash past and back" becomes a charge? Both are forced by "neither face hidden" and the headroom. Proposed default: yes.
2. Should the spec's "pets touch" mean visible pixels (assumed here) rather than frame boxes?
