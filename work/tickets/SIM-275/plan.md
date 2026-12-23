Status: READY

# Plan — SIM-275: Varied pet battle attacks that touch the other pet (GAM-11)

## In short
- Three styles: **headbutt**, **pounce**, **dash**. The style comes from the match id and the round number, on the client.
- The distance between the pets is measured from their visible pixels at runtime, so every pair touches at 1250 ms.
- The loser is hit in its place, then thrown up and back. A tie bumps in the middle.
- Repaint cap: **13** per reveal (today 10).
- No High path, endpoint, migration, rule or time change. Predicted tier Medium. About 230 non-test lines (40 of them demo)
  and 220 test lines. No split.

Positions and counts come from reading code and art, and hand calculation. Nothing was run.

## Scope summary
- D249: "each round uses a random attack style, the same for every viewer and not tied to the move. The winning pet touches
  the other one with a small impact spark, and the loser is thrown up and back; on a tie both bump in the middle and bounce
  back. Existing pet frames only (SIM-275). Amends D245 and GAM-11."
- D248: "the hit lands about 1.25 s after the round resolves".
- GAM-11 *The fight*: "The hands are drawn behind both pets, so a lunge hides no face. [...] The animation ends before the
  next round opens, and a viewer who arrives later sees the end state."
- GAM-11 *Reduced motion and accessibility*: "nobody gets more than 3 flashes a second".

**Spec text** (`docs/spec-v1.md`, GAM-11)
- *The fight*, line 4004: add D249 to the list. Replace "the winner's pet lunges and the loser's pet recoils; on the same
  move both lunge half way and nobody is hurt." with:
  > the winner's pet attacks in one of three styles (a headbutt, a pounce or a dash) and touches the loser's pet, with a
  > small impact spark; the loser's pet is thrown up and back and returns to its place. The style is picked at random per
  > round, never the same twice in a row, is the same for every viewer and says nothing about the move. On the same move
  > both bump in the middle and bounce back, and nobody is hurt.
- Same bullet: "so a lunge hides no face" becomes "and the pets only touch at their edges, so no face is hidden".
- *Reduced motion*, line 4015: "pets do not lunge or recoil" becomes "pets do not move and there is no spark".

## Choreography
Step `n = floor((now - t0) / 125)`. All styles rest in steps 0-3 (the hands travel) and from step 14 (1750 ms).

`R` is the **reach**: how far the pets must close in, together, for their silhouettes to overlap by 1 px, with the frames
and lifts of that step. A pose is `x = round(px + part * R)`, towards the other pet. The right pet mirrors.
Cells below show `x, lift, walk frame`; "turn" means mirrored, looking away.

| Step (ms) | Headbutt: winds up, one flat rush, pushes on | Pounce: waits, one high arc, bounces off | Dash: feint, runs back, returns and hits | Loser (all styles) | Tie (each pet) |
|---|---|---|---|---|---|
| 4 (500) | -4, 0, w1 | -4, 0, w0 | R/3, 0, w1 | rest | -4, 0, w0 |
| 5 (625) | -8, 0, w0 | -4, 0, w0 | 2R/3, 0, w2 | rest | -4, 0, w0 |
| 6 (750) | -8, 0, w0 | -4, 0, w0 | 2R/3, 0, w2 | rest | -4, 0, w0 |
| 7 (875) | -8, 0, w0 | R/4, 12, w1 | R/4, 0, w1 turn | rest | -4, 0, w0 |
| 8 (1000) | R/3, 0, w1 | R/2, 18, w1 | -6, 0, w0 | rest | R/6, 0, w1 |
| 9 (1125) | 2R/3, 0, w3 | 3R/4, 16, w1 | R/2, 0, w1 | rest | R/3, 0, w3 |
| **10 (1250) hit** | **R, 0, w2** | **R, 8, w2** | **R, 0, w2** | **rest: 0, 0, w0** | **R/2, 0, w2** |
| 11 (1375) | R, 0, w2 | 2R/3, 8, w1 | 2R/3, 0, w0 | -6, 10, w0 | R/6, 6, w2 |
| 12 (1500) | R/2, 0, w3 | R/3, 0, w3 | R/3, 0, w1 turn | -12, 0, w0 | -4, 0, w0 |
| 13 (1625) | R/4, 0, w1 | R/6, 0, w1 | R/8, 0, w3 turn | -6, 2, w1 | -2, 0, w0 |
| 14+ (1750) | rest | rest | rest | rest | rest |

**Corrections applied to every pose, in this order**
1. **Hover.** A flier adds its 6 px to the lift and keeps its wing clock instead of the walk frame.
2. **Lift cap.** The visible top stays at footprint y >= -3: `lift <= max(0, 48 - visible height)`. The heart pills end at
   y -4. A 16 px pet is never capped (hover plus 18 leaves its top at y 5 or lower). A 48 px pet gets about 3 to 8 px.
   The arena art makes the canvas start 16 px higher, so nothing is clipped on the top row (`placement.ts:304`; check it).
3. **Shared rows, step 10 only.** While the pets share fewer than 4 rows and one is off the floor, lower the higher one by
   1 px. So a Butterfly swoops down to a snake, and a pounce lands on a low pet instead of over it.
4. **Reach** from the resulting frames and lifts. No shared row at all: use each pet's furthest pixel, which is never less
   safe.
5. **Inside the arena.** `x >= cell width / 2 - 24`. The throw is 12 px for a 16 px pet and 8 px for a 32 px wide one.
6. **Rounding on a tie.** The right pet takes `R - left`, when both rounded up.

- `part` is at most 1 and the loser only moves away, so **no pose passes through the other pet**; at most 1 px per row
  overlaps. Turned poses stay at R/3 or less, where the attacker's back cannot reach the other pet.
- A missed choice: the other pet attacks in the round's style. Both missed: no movement and no spark.
- The deciding hit is the same: the loser is back in its place at 1750 ms and lies down at 2000 ms, as today.

**Impact spark**, one per hit or tie, drawn in the ink and paper tones of the hands
- Step 10: a 4 x 4 centre and four 2 x 2 corners, 10 x 10. Step 11: only the corners, moved out to 14 x 14. Then gone. It
  appears once, so nothing flashes.
- Place: x is the contact column; the centre is 6 px above the visible top of the lower pet, and not above y 5. Both steps
  use the position of step 10.
- It is drawn **behind both pets** and over the hands, so it can never cover a face. On the shorter pet's side there is
  always free space, and at step 11 the pets have parted.

**Order**, back to front: attacker's shadow, hands, spark, the other pet, attacker. On a tie the right pet counts as the
attacker. At rest the order and the ids are as today.
- Painter ids sort by name on one line (`depth.ts:193`): `arena:down:<side>` (the upper pet's shadow), `arena:fx:*`,
  `arena:hit`, `arena:left` / `arena:right`, `arena:up:<side>`. No `baseY` change, so furniture and people sort as today.
- The upper pet's shadow must be its own painter: at contact two small pets' shadows overlap by a few px and it would
  darken the other pet's feet. Shadows stay on the floor and follow x only.
- A jumping small pet covers part of the hands for about 0.4 s. They have been in view for 0.9 s by then and the board
  shows both moves. It covers no heart and no face.

## Style choice
`src/lib/pet-battle/attack-style.ts`, pure:
```ts
pick(n) = fmix32(fnv1a(`${n}:${battleId}`))      // fmix32: the MurmurHash3 finaliser
s(1) = pick(1) % 3
s(n) = (s(n - 1) + 1 + (pick(n) % 2)) % 3
```
- Never the same twice in a row, and no state is needed: a reload, a late viewer and another device all compute the same.
- `fnv1a` alone does not work. Its lowest bit only depends on the lowest bits of the characters, so `% 2` alternates with
  the round digit and a match would show two styles only. `fmix32` mixes the high bits in.
- The inputs are the match id and the round number, both public before the round. The move is not an input.

## Acceptance criteria → verification
Demo: `/dev/pet-battle?state=map-fight` in `next dev`.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Three styles easy to tell apart; they vary; no repeat in a row | `attack-style.test.ts` (all); GIFs at zoom 1 and 0.4, small and large. See Approach 6 for two 48 px pets |
| 2 | Same style after a reload, late, on another device; tells nothing about a move | `attack-style.test.ts` "the same for the same match and round"; `useArenaScene.test.ts` "the style follows the match and the round, not the moves"; demo `&late=600` against `&late=0` |
| 3 | The pets touch in every pairing, on both sides; no face hidden | `arena-painters.test.ts` "at the hit the visible pixels touch, for every pair of pets", "never more than 1 px over each other in any step"; demo pairs |
| 4 | Loser thrown up and back, inside the arena; tie; missed choice; both missed | "who attacks and who is thrown in all 16 pairs", "steps", "stays inside the arena and below the hearts" |
| 5 | Hearts, "-1", board readable and changing at the hit; ends before the next round | Same "stays inside" test; `ArenaBoard.test.tsx` and `arena-board.test.ts` unchanged; still from 1750 ms (`SHOW_MS` 2000); demo on the top row, zoom 0.4 to 3 |
| 6 | No blood; at most 3 flashes a second; reduced motion as today | "the spark shows once"; "reduced motion: ..." (unchanged); demo with `prefers-reduced-motion` |
| 7 | Repaint cap | "at most 13 repaints in a reveal" |

**The cap, counted from the tables** (changes of the frame key after the first paint; steps 0-3 give 3, the return to rest 1)

| Case | Different poses in steps 4-13 | Repaints |
|---|---|---|
| Headbutt | 8 (steps 5-7 are one) | 12 |
| Pounce | 8 (4-6) | 12 |
| Dash | 9 (5-6) | **13** |
| Tie | 7 (4-7) | 11 |
| Both missed | 0 | 3 |

Today's 10 is the same number in both counts (10 different frames, 10 changes). The test must count changes: the dash may
come back to an earlier pose, and a set would miss that. Wing ticks of a flier come on top, as today.

## Ming verification after merge
- One match on a real phone: the three styles are easy to tell apart and no frames are dropped (with the open part of M-266).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/pet-battle/attack-style.ts` (new) | `AttackStyle`, `attackStyle(battleId, no)` | Criteria 1, 2 | No |
| `src/lib/sprites/silhouette.ts` (new) | `Front`, `frontProfile`, `reachOf` | Criterion 3 | No |
| `src/lib/sprites/arena-painters.ts` (17-39, 68-157, 174-235) | Pose tables, placing, order, spark, frame key; `reveal.style`; optional `front` | Criteria 1, 3-7 | No |
| `src/lib/sprites/depth.ts` (204-262) | Optional `front`, passed to `arenaPainters` | Wiring | No |
| `src/ui/roomlayout/pet-front.ts` (new) | `petFront(atlas, key)`: canvas read and cache | Criterion 3; R1 keeps canvas out of lib | No |
| `src/ui/roomlayout/WalkLayer.tsx` (226-252) | `front: (key) => petFront(cur.atlas, key)` | Wiring | No |
| `src/ui/roomlayout/useArenaScene.ts` (76) | `reveal: { moves, t0, style }` | Criterion 2 | No |
| `src/app/dev/pet-battle/{page.tsx,MapDemo.tsx}` | `style`, and `pets=<a>,<b>` | GIFs | No |
| `docs/spec-v1.md` (4004-4006, 4015) | Text above | Scope | No |
| `attack-style.test.ts`, `silhouette.test.ts`, `pet-front.test.ts` (new); `arena-painters.test.ts`, `useArenaScene.test.ts` | See below | R5 | No |
| `work/tickets/SIM-275/screenshots/*` | GIFs, screenshots | UI PR rule | No |

Not touched: `arena-scene.ts` (the ticket lists it, but the scene already has `battleId` and `last.no`), `RoomMap.tsx`,
`ArenaBoard.tsx`, `arena-board.ts`, `paint.ts`, `rules.ts`, `src/server/**`.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `attack-style.test.ts` › "the same for the same match and round" | Pure; a few fixed values, so a later change of the hash is noticed |
| … › "never twice in a row" | 2000 ids, rounds 1-10 |
| … › "no style is favoured" | 2000 ids: each style 30 to 37% of all rounds; in every round 2-10 the "+1" step is 45 to 55%; at least 99% of matches show all three styles within 10 rounds. **Fails with plain `fnv1a`**: check that once and write it in `impl-log.md` |
| `silhouette.test.ts` › "the front of each row, empty rows are null" | `frontProfile`, alpha threshold |
| … › "reach: 1 px overlap in the tightest shared row, lifts shift the rows, no shared row uses the furthest pixels" | `reachOf` |
| `pet-front.test.ts` › "reads a frame once per image and key; another image is read again" | Cache |
| … › "null, and not tried again, when the pixels cannot be read" | No context, `getImageData` throws |
| `arena-painters.test.ts` › "at the hit the visible pixels touch, for every pair of pets" | All 19 x 19 `PET_IDS`, three styles, both sides, tie, four wing frames. Fronts and pixels from `public/sprites/office.png` with `decodePng`. Rasterise both bodies from the painters' ops, **independently of `reachOf`**: at least 1 shared pixel, at least 4 shared rows |
| … › "never more than 1 px over each other in any step" | Per row, steps 4-13, turned poses too; cat_black, snake, butterfly, dino, magician and two made-up 16 px uploads (4 px wide in a wide margin; only 5 rows high), all pairs |
| … › "stays inside the arena and below the hearts" | Same pets: visible x within the footprint, visible top >= -3, shadow on the floor |
| … › "without readable pixels the pets still close in" | `front` missing or null: 3/4 of the cell counts as visible |
| … › "the attacker is in front, its shadow and the spark behind both pets" | Both sides, tie, `sortPainters` order; ids at rest as today |
| … › "the spark shows once, in steps 10 and 11, and can be seen" | None when both missed or with reduced motion; at step 10 or 11 at least 8 ink px are not under a pet, for all pairs of the seven pets above |

**Existing tests that change on purpose** (`arena-painters.test.ts` unless named)
| Test | Change |
|---|---|
| helpers `body`, `moved` (42, 258) | Also find `arena:up:<side>`; `reveal` fixtures get a `style` |
| "at most 10 frames in a reveal" (225) | "at most 13 repaints in a reveal": key changes, all styles, all 16 pairs; exactly 13 for a dash |
| "who lunges and who recoils in all 16 pairs" (269) | Same table of who; poses at step 10 are `part` 1, 1/2 or rest, and the loser moves at step 11 |
| "steps: ..." (281) | One expectation per style, loser and tie; still from 1750 ms; the shadow is in its own painter |
| "two 32 px pets touch and never overlap; ..." (298) | Replaced by the three pixel tests: cells now overlap, pixels do not |
| "the hands stay above a 16 px pet at full lunge ..." (319) | A tie at step 10, magician against snowman, keeps its assertions on the hands |
| "a Butterfly and a pet with only a sit frame move the same distance" (344) | "... touch and are thrown": no fixed 16 and 8 px |
| `useArenaScene.test.ts` "places a reveal on the perf clock ..." (32) | `toEqual` gains `style`; new test "the style follows the match and the round, not the moves" |

**Must pass unchanged:** *place*, *Butterfly*, *uploaded pet*, *loser*, *depth*, *effects* (lines 45-212, apart from the
`style` in fixtures), "is constant while choosing ..." (238), "reduced motion: ..." (335), `keepT0`, `depth.test.ts`,
`arena-scene.test.ts`, `arena-board.test.ts`, `ArenaBoard.test.tsx`.

## Approach
1. **Style** with its tests.
2. **`silhouette.ts`** (lib, pure).
   - `type Front = readonly (number | null)[]`: per row, top to bottom, `rightmost opaque x + 1 - w / 2`; null for an empty
     row. Opaque is alpha >= 128. Frames face east, so the value also holds for the mirrored right pet.
   - `reachOf(a, liftA, b, liftB)` returns `{ reach, rows, frontA }`. Rows are matched by height above the floor.
     `reach = 48 - max(a + b) + 1` over shared rows; 48 is the distance between the two box centres. `rows` is the number
     of shared rows, `frontA` the left pet's front at the tightest one (for the spark's x).
3. **`arena-painters.ts`.**
   - Tables as data: `Record<AttackStyle, Pose[]>` for steps 4-13, one `THROWN`, one `TIE`. `RevealPose` becomes
     `{ px, part, lift, frame, turn? }`. `revealPose(step, moves, style)` stays symbolic and pure; `REST_STEP` is 14.
     `LUNGE_PX`, `TIE_PX` and `RECOIL_PX` go.
   - One function places both pets for a step (corrections 1-6). The spark calls it for step 10.
   - The profile is taken **per drawn frame** (the body op's key, so a `sit` fallback works too), not as a union: a union
     can be 1 or 2 px wider than the frame drawn at the hit, and then the pets do not touch. A flier's wing can move the
     contact by a px while it flaps; it repaints then anyway.
   - `arenaFrameKey` uses the effect step and both symbolic poses. It needs no pixels.
   - Share the paper-and-ink box drawing of `effectOps` with the spark.
   - With `still`, or without a reveal, everything is as today and no pixels are read.
4. **`petFront`** (ui). `frameSource`, a small canvas, `getImageData`, `frontProfile`. Cache: `WeakMap` by image, then
   by key, like `tintCaches` in `paint.ts:22`. It lives as long as the image; no size limit, since only fighters' frames
   get in (at most 5 keys per pet). A failure is stored as null. Fallback in lib: every row of the cell reaches `3w / 8`.
5. **Demo.** `style=headbutt|pounce|dash|all`: search `fight-${loop}-${k}` for an id whose round 1 has that style, in place
   of the id at `MapDemo.tsx:253`; `all` steps through the three. Without it ids stay as today. `pets=<a>,<b>` takes any
   `PET_IDS` value or `upload`, next to the four presets.
6. **Browser check and PR.** Zoom 0.4, 1, 3; 390 px; top row; `late=600`, `1300`, `1900`; reduced motion.
   - GIF of every style with `cat_black,shiba`, `cat_black,magician`, `magician,cat_black` and `chibi_girl,magician`; one
     each of `guard-guard`, `none-attack`, `butterfly,snake` and `upload,dino`.
   - Look at **two 48 px pets** first: the lift cap makes their pounce low, so it differs from the headbutt mostly by
     timing (no wind-up, bounces off). If they look alike, change numbers in the pounce table only (for example two
     short hops, lifts 12, 0, 12, 8 in steps 7-10) within the cap of 13, and record it. Do not raise the lift cap.
   - If the "can be seen" test of the spark fails for a pair, change its y offset only, never its place in the order.

Rules: R1 (lib pure, canvas in ui, `@/` imports), R4 (files outside the list go into `impl-log.md`), R5 (tests above).

## Specialist input used
Agreed by both and adopted: visible pixels at runtime, contact at step 10 with the loser in place, the throw after it, style
from match id and round, role-based order, one spark, no pose through the other pet.

| Point | Decision | Why |
|---|---|---|
| Styles (ux 4, frontend 3) | **Three** | The spin is the weakest at phone zoom by ux's own note; it would add a rear profile and more GIFs |
| Third style (ux tap and hit, frontend charge) | **Dash: feint, turn, run back, return, hit** | A tap touches before the hearts change; a charge looks like a headbutt. Running to and fro is nearest to "dash past and back" |
| Contact step (frontend 9 and 10) | Step 10 only | The hit and the hearts are one moment (D248) |
| Profile (ux per frame, frontend union) | Per drawn frame | Exact contact at the hit |
| Clamp | `x` is a part of each step's own reach | Same guarantee as ux's `min(x, D)`, without a second rule |
| Throw (ux 12 by back edge, frontend 8) | 12, limited by the cell width | Needs no rear profile |
| Lift cap (ux with `arena.y`) | One limit, y -3 | The canvas already starts at the art's headroom |
| Order (frontend `baseY` + 0.25) | Ids | `baseY` would put the attacker over a person standing on the same line |
| Spark (both: over the pets) | **Behind them** | Above a small pet's head is where a larger pet's face is |
| Cap (ux 15, frontend 12) | 13 | Counted above |
| Hash | frontend's `fmix32(fnv1a())` | ux's plain hash has the two-style fault |

## Assumptions
- "Touch" means the visible pixels, not the frame boxes.
- A sparse upload touches with whatever pixel sticks out furthest.
- **Batch.** BUG-048 edits `RoomMap.tsx` and SIM-274 the server; this ticket edits neither. The only shared file is
  `docs/spec-v1.md`, in different sections (PRE-13; GAM-09 and GAM-10; here GAM-11). Expect at most a simple rebase.
- SIM-273 is merged; line numbers are from the current tree.

## Blocking questions
None. Non-blocking, for Ming (the batch is approved with the defaults):

1. Two of your three examples change a little; the headbutt stays as you described it. Is that fine? Default: **yes**.
   - **"Dash past and back"**: running through the other pet hides a face, and a large pet has no room to jump over it below
     the hearts. Instead the pet dashes at the other one, stops just short, turns and runs back, then dashes in and hits.
   - **"Jump onto the other pet"**: it comes down on the other pet's front edge, not on its head, for the same reason. Large
     pets jump only a few px, because the hearts are right above them.

## Split proposal
None.
