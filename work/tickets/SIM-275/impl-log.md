## Attempt 1 — 2026-12-23

### Files touched
| File | Required because |
|---|---|
| `src/lib/pet-battle/attack-style.ts` (new) | Style from match id and round, never twice in a row (criteria 1, 2) |
| `src/lib/sprites/silhouette.ts` (new) | Visible front per row and the reach, so the pets touch (criterion 3) |
| `src/lib/sprites/arena-painters.ts` | Pose tables, placing corrections 1-6, painter order, spark, frame key, `reveal.style` |
| `src/lib/sprites/depth.ts` | Passes `front` to `arenaPainters` |
| `src/ui/roomlayout/pet-front.ts` (new) | Canvas read and cache of a frame's front |
| `src/ui/roomlayout/WalkLayer.tsx` | Wires `petFront` |
| `src/ui/roomlayout/useArenaScene.ts` | Puts the style into the reveal |
| `src/app/dev/pet-battle/{page.tsx,MapDemo.tsx}` | Demo: `style=`, `pets=<a>,<b>` |
| `docs/spec-v1.md` | GAM-11 *The fight* and *Reduced motion* text from the plan (D249) |
| `work/tickets/SIM-275/screenshots/*` | UI PR rule |

### Deviations from the plan
1. **Spark tones are inverted** (paper centre, ink outline, still the two tones of the hands). With ink on paper the spark
   drawn over a hand (every tie, and large pairs) read as part of the hand. Seen on rendered pixels before the change.
2. **Spark steps 5 px aside** (`SPARK_ASIDE`) towards the lower pet when the two visible tops differ by 6 px or more.
   Without it a large pet hid the centre and three of the five squares (cat_black against magician, both sides). The
   order (behind both pets) and the y rule are unchanged, so no face is covered.
3. **"no style is favoured"**: "all three styles" is counted over rounds 1-9 with at least 98%, not rounds 1-10 with at
   least 99%. With the plan's window the test **passed** with plain `fnv1a`: the two-digit round 10 repeats the step of
   round 9 and so always adds the third style. With the new window plain `fnv1a` fails (0 against 0.98), checked once;
   with `fmix32` it passes.

### Tests added / changed
- `attack-style.test.ts` › the same for the same match and round; never twice in a row; no style is favoured
- `silhouette.test.ts` › the front of each row; 1 px overlap in the tightest shared row; no shared row
- `pet-front.test.ts` › reads a frame once per image and key; null, and not tried again
- `arena-painters.test.ts` › at most 13 repaints (all styles, 16 pairs, dash exactly 13); who attacks and who is thrown;
  steps per style, loser and tie; at the hit the visible pixels touch (19 x 19 bundled pets, three styles, both sides,
  tie, wing frames); never more than 1 px over each other; stays inside the arena and below the hearts; without readable
  pixels; order of attacker, shadow and spark; spark once and visible; Butterfly and sit-only pet; the existing tests
  changed as the plan lists
- `useArenaScene.test.ts` › the style follows the match and the round, not the moves; `toEqual` gained `style`

### Repaints per reveal (cap 13, today 10)
Headbutt 12, pounce 12, dash 13, tie 11, both missed 3 (the plan's count; the test asserts at most 13 for every case
and exactly 13 for a dash). Wing ticks of a flier come on top, as before.

### Checks (actual output summary)
- typecheck: exit 0 (`next typegen && tsc --noEmit`)
- check:layers: `check-layers: 2753 files, no violations`
- format:check: `All matched files use the correct format.`
- test: `Test Files 1081 passed | 1 skipped (1082)`, `Tests 11765 passed | 7 skipped (11772)`
- build: exit 0
- `test:db`: not run (no server or database code changed)

### What was looked at
- Rendered every step with a throwaway Vitest script (not committed): chibi_girl with magician and dress_girl,
  cat_black with shiba and magician, magician with cat_black, butterfly with snake; three styles and a tie.
- A throwaway scan of all 19 x 19 pairs after the spark change: at steps 10 and 11 at least 37% of the spark's pixels
  (at least 18 ink px) are not under a pet.
- Browser (`next dev` on 3275, Playwright with a fake clock): all styles with four pairings at zoom 2; 390 px at zoom 1
  (large and small); tie; upload against dino; butterfly against snake; arena in the top row (nothing clipped); zoom 0.4
  and 3; `late=600`, `1300`, `1900`; reduced motion (no movement, no spark).
- The three styles are easy to tell apart at phone zoom: the pounce is in the air (also for two large pets, so the
  pounce table was not changed), the dash runs out early and turns back, the headbutt winds up and rushes flat.

### What was not tested
- A real phone (M-266 / Ming verification), frame drops.
- Real uploaded art (the demo's made-up sheet only).
- `none-attack` and `none-none` in the browser (unit tests only).
- A second real device for the same style (unit tests: pure function of match id and round).

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The "-1" pill lies over the right pet's head area for large pets; at phone zoom it covers part of a thrown face for one
  or two steps, and can sit beside the spark. It is the existing board overlay, not changed here.
- At zoom 0.4 name tags cover most of a small demo arena (existing).

### Scope self-check
- Could the diff be smaller? No: each file is in the plan's list.
- Diff size: see `git diff --stat` (about +700 / -160 in changed files, most of it tests, plus six new files).
