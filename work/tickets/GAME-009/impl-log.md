# Implementation log — GAME-009

## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/types.ts`, `keys.json`, `registry.ts` | `SpriteAnim`, `variantOf`/`states`/`anim`; 7 variant keys (`fx.steam.0..2`, `device.monitor.{n,e,s,w}.on`); `isPlaceableKey`, `PLACEABLE_ENTRIES` (A3) |
| `src/lib/layout-editor/palette.ts`, `map-items/library.ts`, `sprites/device-sprites.ts`, `validate/layout.ts`, `map-items/art.ts` | variant keys filtered at the five enumerators |
| `src/lib/validate/sprite-manifest.ts` | `states`/`anim` rules |
| `src/lib/sprites/ambient.ts` (new) | pure picker on a 125 ms grid, painters, `ambientOn`, `ambientTicking`, `PulseOp` |
| `src/lib/sprites/placement.ts` | `AmbientItem`, `art.ambient`, `states.on` path, "over" items, pulse items |
| `src/ui/roomlayout/paint.ts`, `WalkLayer.tsx`, `RoomMap.tsx` | pulse op, ambient painters after idle, combined repaint key, hidden stop, fail path, mount condition |
| `scripts/sprites/pack.mjs` | skip art-less variants, copy `states`/`anim` only when all frames have art, exported `selfCheck` mirrors validator |
| `assets/art/derive/fx-steam-{0,1,2}.json`, `assets/art/export/fx.steam.{0,1,2}.png` (new) | original steam art |
| `public/sprites/office.png`, `office.json` | `pnpm sprites:pack --keep-atlas` (3 export frames, `prop.mug.anim`) |
| `scripts/sprites/fixtures/atlas-before-game-009.json` (new) | pre-change digest of all 238 base frames |
| tests: `ambient.test.ts`, `registry.test.ts` (src, new), `placement.test.ts`, `validate/sprite-manifest.test.ts`, `paint.test.ts`, `scripts/sprites/{committed-atlas,pack,registry}.test.ts` | per plan |
| `docs/art/style-guide.md` | §8b "Ambient frames (GAME-009)", §7 row |

### Commands
- Base: `mkdir -p .cache/sprites/base-009; git show origin/feature/change-game-ui:public/sprites/office.{png,json} > .cache/sprites/base-009/office.{png,json}` (png identical to the working copy before changes).
- Fixture (made BEFORE any atlas or registry change): one-off `node --input-type=module -e` using `frameDigest` of pack.mjs over every key of the base atlas, writing `{w,h,anchor,head?,tiles,blocks,source,sha}` -> 238 keys (matches GAME-007's count).
- Art: `pnpm sprites:derive assets/art/derive/fx-steam-0.json assets/art/derive/fx-steam-1.json assets/art/derive/fx-steam-2.json`, then `pnpm sprites:pack --keep-atlas` (no `--force`): "241 frames (3 export, 177 map, 61 placeholder)". `pnpm format` after.
- Final `prop.mug.anim.offset` = `[6, -8]` (steam 8x10, started at `[4, -8]`; moved 2 px right to sit over the cup opening).
- Review image for Ming (steam frames over the mug, 8x, columns: mug alone, steam 0, 1, 2): `/tmp/claude-0/-home-user-simap/e235f573-a2eb-5f50-a4b0-fb18e021cb33/scratchpad/game-009-steam.png`.

### Tests added / changed
- `ambient.test.ts` (new): picker boundaries, seed phase, clamp, key stable within a tick and changes only on 125 ms multiples, at most 8 changes per 1000 ms for 50 mixed items (4 unaligned starts), painters, `ambientOn`, `ambientTicking`.
- `placement.test.ts` "ambient items (GAME-009)": AC1 deep-equal without `ambient`, no option = no field, `ambient:false`, mug over item (offset, seed), custom image / remapped rows, missing frame, `replace` ignored, pulse per monitor, `states.on` fixture.
- `sprite-manifest.test.ts`: no-states manifest unchanged, valid cases, one case per rejection.
- `paint.test.ts`: pulse fill at its screen rect, idle mask erases before ambient ops, `paintRoom` ignores `list.ambient`.
- `pack.test.ts`: art-less variants skipped, states/anim copied only with art, `selfCheck` rejections; the placeholder-pack test now expects keys without variants.
- `scripts/sprites/registry.test.ts`: optional-key test includes variants; new variant-rules test. `committed-atlas.test.ts`: "every pre-GAME-009 frame is unchanged" (238) and the mug anim / no `.on` / no `states` test.
- `src/lib/sprites/registry.test.ts` (new): variants excluded from palette, library, device families, `spriteInfo`, `spriteAllowedFor`.
- Not written as planned: the "custom placeholder art gives no item" case (only the custom-image and remapped-row cases are covered; a placeholder is a `custom` item and takes the same early return in `emitItem`).
- Plan deviation in a test: the AC1 test adds `anim` only (not `states`) when presence is present, because the `states.on` swap is deliberately static and ungated (it must stay under reduced motion, plan A6). It is covered by its own test.

### Checks (actual output summary)
- typecheck: `pnpm typecheck` ok (types generated, tsc no errors); `pnpm check:layers`: "1338 files, no violations".
- format:check: exit 0.
- test: Test Files 530 passed | 1 skipped (531); Tests 5303 passed | 7 skipped (5310).
- build: `pnpm build` exit 0.
- DB checks: skipped, no `DATABASE_URL`; no schema change.

### Shadow audit (A5, no change made)
Registry keys with `blocks: true`, layer `furniture` and `shadow: false`: `elevator`, `stairs`. Candidates for a follow-up only.

### Out-of-plan files
- `src/lib/layout-editor/palette.test.ts` — its "every fixture-group key is reachable" expectation must skip variant keys (`fx.steam.*` is group `prop`).
- `src/lib/sprites/bundled.test.ts` — "the set equals the sprite-map keys" now also counts export PNGs (the first `export` frames ship in this ticket).

### Follow-ups (noticed, not done)
- GAME-009.1: plant sway (runtime `replace`, original art) and `device.monitor.*.on` art.
- `elevator` and `stairs` block but have no contact shadow.
- A tab running the old client rejects the new `anim` / `fx.steam.*` keys until reload (plan: accepted).
- Not verified here: the Chrome busy-room check and background-tab check (Ming).

### Scope self-check
- Could the diff be smaller? No; the files and tests are the plan's list plus the two test files above.
- Diff size: about +1400 / -56 lines against `origin/feature/change-game-ui` (includes the regenerated `office.json/png` and the 238-key fixture).
