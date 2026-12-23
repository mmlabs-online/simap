# GAME-055: Draw six new pets (three critters, three humans)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | GAME-054 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-22 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/566 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Six original pets in the sprite atlas, so a later migration (GAME-056) can put them in every org's shop.

## Scope reference
Spec VIS-08 *Art*; D237; D223 (human cell); D138 (Claude draws, Ming reviews); OQ-252 (frame set).

## Scope
- `dino`, `bell_cat`, `bear_kid` (32 x 32 cell) and `kungfu_kid`, `detective_kid`, `magician` (32 x 48 cell) in `scripts/sprites/pets.mjs`; 96 exports, atlas, registry keys, style guide.
- Original characters; no copyrighted character is drawn (D237).

## Out of scope
- Seeding (GAME-056). Renderer changes; the other 13 pets' frames.

## Acceptance criteria
- [x] 16 frames per pet in the committed atlas, every pixel outlined, readable on light and dark.
- [x] No other atlas frame changes (fixture of the pre-GAME-055 atlas).
- [x] Ming approves the preview and the in-map screenshot (D138).

## Test plan
- Vitest: `scripts/sprites/pets.test.ts`, `committed-atlas.test.ts`. Manual (Ming): `screenshots/`.

## Notes / answers from Ming
- 2026-12-22: "tôi muốn thêm những con pet này" (three pictures), then three more pictures.
- 2026-12-23 Ming, asked to approve the art and names of the six pets (pets-preview.png, pets-map.png): "Duyệt hình, mở PR".

## Handoff

### 2026-12-23 — claude — DONE
- Done: art approved by Ming; review PASS. After the review: two stray gold pixels on the seated Bell cat's belly removed (review finding 1), style guide and header comment completed; all checks re-run.
- In progress / next: Ming merges the PR; then GAME-056 (seed migration, High, plan first).
- Gotchas: board rows for GAME-052 to GAME-055 still have to be added on `main`.
