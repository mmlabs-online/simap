# GAME-050: Draw the White snake pet

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-18 |
| Claimed by | claude@2026-12-18T04:18Z |
| PR | https://github.com/mmlabs-online/simap/pull/555 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
A new pet, the White snake (bạch xà): exactly the existing Snake (GAME-044) with a white palette. Same shape, the same frames (walk s/e/n/w × 4, sit s/e/n, sleep) and the same behaviour.

## Scope reference
Spec VIS-08 *Starter set* (pets); D218 (Snake, GAME-044); Ming 2026-12-18: "vẽ thêm con bạch xà, y như con rắn hiện tại đang có nhưng màu trắng".

## Scope
- `scripts/sprites/pets.mjs`: new id `snake_white` with `SHAPE.snake_white = "snake"` and a white palette under the same keys as `snake`:
  - `O` outline
  - `B` back: white
  - `S` spot/shade: light cool grey
  - `H` highlight: pure white
  - `L` belly: cream
  - `E` eye
  - `N` red tongue
  - `T` blush
  The palette uses section 3 colours of the style guide, and the result must read as white on both the light and the dark floor.
- Export `assets/art/export/pet.snake_white.*.png`, then `pnpm sprites:pack --keep-atlas`.
- The other pets' pixels stay unchanged. An atlas-before fixture test guards this, as in GAME-047/049.
- The script's `PET_IDS` gains `snake_white` (lib `PET_IDS` follows in GAME-051, which seeds it; the script-vs-lib test becomes a prefix test meanwhile, as in GAME-047).

## Out of scope
- The shop / DB seed (GAME-051), the name in the UI, any new behaviour.

## Acceptance criteria
- [ ] `pet.snake_white.*` frames exist in the atlas, with the same sizes, anchors and frame count as `pet.snake.*`.
- [ ] Pixel-for-pixel, the White snake is the Snake with only the palette changed (test).
- [ ] No other atlas frame changes (fixture test).
- [ ] The review sheet shows both snakes side by side; the PR shows it.

## Test plan
- Vitest: `scripts/sprites/pets.test.ts` (shape equality with `snake`, palette applied), committed atlas test.
- PR screenshot: the review sheet from `pnpm sprites:pets`, with the snake and the white snake side by side.

## Notes / answers from Ming
- 2026-12-18: "vẽ thêm con bạch xà, y như con rắn hiện tại đang có nhưng màu trắng".

## Handoff
