# GAME-055: Draw six new pets (three critters, three humans)

| Field | Value |
|---|---|
| State | REVIEW |
| Priority | P2 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | GAME-054 |
| Needs Ming | Approve the art and names (D138) |
| Attempts | 0 |
| Created | 2026-12-22 |
| Claimed by | claude@2026-12-22 |
| PR | — |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Six original pets in the sprite atlas, so a later migration (GAME-056) can put them in every org's shop.

## Scope reference
Spec VIS-08 *Art*; D236; D223 (human cell); D138 (Claude draws, Ming reviews); OQ-252 (frame set).

## Scope
- `dino`, `bell_cat`, `bear_kid` (32 x 32 cell) and `kungfu_kid`, `detective_kid`, `magician` (32 x 48 cell) in `scripts/sprites/pets.mjs`; 96 exports, atlas, registry keys, style guide.
- Original characters; no copyrighted character is drawn (D236).

## Out of scope
- Seeding (GAME-056). Renderer changes; the other 13 pets' frames.

## Acceptance criteria
- [x] 16 frames per pet in the committed atlas, every pixel outlined, readable on light and dark.
- [x] No other atlas frame changes (fixture of the pre-GAME-055 atlas).
- [ ] Ming approves the preview and the in-map screenshot (D138).

## Test plan
- Vitest: `scripts/sprites/pets.test.ts`, `committed-atlas.test.ts`. Manual (Ming): `screenshots/`.

## Handoff
