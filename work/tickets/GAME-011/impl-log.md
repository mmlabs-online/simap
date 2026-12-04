# Implementation log — GAME-011

## Attempt 1 — 2026-12-04

### Commands
- Fixture BEFORE any change: `mkdir -p .cache/sprites/base-011`, `git show origin/feature/change-game-ui:public/sprites/office.{png,json}` into it (png identical to the working copy), then a one-off `node --input-type=module -e` using `frameDigest` of `scripts/sprites/pack.mjs` over every key, writing `scripts/sprites/fixtures/atlas-before-game-011.json` (`{w,h,anchor,head?,tiles,blocks,source,sha}`): 241 keys.
- Art: `node scripts/sprites/metrocity.mjs && pnpm sprites:derive && pnpm format`, keys hand-added to `keys.json` (8, sorted), then `pnpm sprites:pack --keep-atlas` (no `--force`): "249 frames (3 export, 185 map, 61 placeholder)" (241 + 8).
- Constants kept at the plan's start values after the preview: `TRANS_DROP = 2`, `TRANS_LIFT = { s: 4, e: 5, n: 4, w: 5 }`, `TRANS_CUT = [0, 26, 32, 2]` for every direction (jeans band below the hips; stand hips row 24). Hips row: stand 24, trans 22/21/22/21, sit 19/18/20/18; midpoint 21.5/21/22/21, so within 0.5 row. No `paint` grid was needed (A4 not used).
- Preview for Ming (6x, rows s, e, n, w; columns stand, trans, sit with the default look, then the same with hair style 3; chair under trans and sit, no chair under stand; no text labels, the font has digits only): `/tmp/claude-0/-home-user-simap/e235f573-a2eb-5f50-a4b0-fb18e021cb33/scratchpad/game-011-transition.png`. The one-off script that made it was a temporary vitest file, deleted (not committed). Looked at it: the half-crouch reads as midway in all four directions, head and hair follow the body, legs close up with the feet unchanged, no distortion.

### Files touched
| File | Required because |
|---|---|
| `scripts/sprites/fixtures/atlas-before-game-011.json` (new) | Pixel-identity fixture of the 241 base frames |
| `scripts/sprites/metrocity.mjs` | `TRANS_*` constants, third sheet column, 8 sprite-map entries, `METROCITY_KEYS` |
| `assets/art/derive/metrocity-sit-{body,shirt}.json`, `assets/art/derived/metrocity-sit-{body,shirt}.png`, `assets/art/sprite-map.json` | Generated art (sheets now 96 x 128) |
| `src/lib/sprites/keys.json` | 8 registry keys |
| `public/sprites/office.png`, `office.json` | Atlas rebuilt with `--keep-atlas` |
| `src/lib/sprites/character.ts` | `Anim` gains `trans`, `hasTransition` |
| `src/lib/sprites/walk.ts` | `TRANSITION_MS`, `leadMs`/`tailMs`, `transition` option, timeline in `plan` and `walkFrame` |
| `src/ui/roomlayout/useWalks.ts`, `RoomMap.tsx` | Pass `transition: hasTransition(atlas?.manifest)` (`atlas` can be null) |
| `scripts/sprites/{committed-atlas,metrocity,registry}.test.ts`, `src/lib/sprites/{walk,character}.test.ts` | Tests below |
| `docs/art/style-guide.md`, `assets/art/CREDITS.md` | Doc accuracy |
| `work/tickets/GAME-011/ticket.md` | Handoff line |

### Tests added / changed
- `committed-atlas.test.ts`: "every pre-GAME-011 frame is unchanged" (241), "the 8 trans frames exist ... stand frame with the thigh band closed up" (pixel compare with the stand frame, head anchor, lift); key count 73 -> 81 base.
- `metrocity.test.ts`: TRANS_KEYS in METROCITY_KEYS and sprite-map anchors; trans cell steps; hips midpoint within 1 row; existing sit/type tests moved to 3 cells per row (12 cells), count +8.
- `registry.test.ts`: optional key list includes the 8 `trans` keys.
- `character.test.ts`: trans resolution (own `w`, mirrored `e`, head and hair follow the body head anchor), `hasTransition`.
- `walk.test.ts`: new describe "sit<->stand transition (GAME-011)": in, out, move, no-transition regression, fades and desk-only (stand pose) seats, cap on the walking part, reduced motion, `walkerOps` with and without the keys.
- Not written: a separate `pack.test.ts` placeholder case for the 8 keys; the existing placeholder tests pass unchanged (no `pack.test.ts` or `contact-sheet.test.ts` edit was needed, the warning count is unchanged in them).
- Bug-ticket regression-first does not apply (feature).

### Checks (actual output summary)
- format:check: exit 0 ("All matched files use the correct format").
- typecheck: exit 0 (types generated, tsc no errors). check:layers: "1342 files, no violations".
- test: Test Files 532 passed | 1 skipped (533); Tests 5331 passed | 7 skipped (5338).
- build: exit 0.
- DB checks: skipped, no schema change.
- Manual `pnpm dev` check not run here (no browser session); Ming checks timing in a room.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The contact-sheet font has digits only, so review composites cannot carry text labels.

### Scope self-check
- Could the diff be smaller? No: each file is needed for the transition, its gate or its tests.
