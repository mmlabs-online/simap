# GAME-052: Draw the Chibi girl pet

| Field | Value |
|---|---|
| State | REVIEW |
| Priority | P2 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-22 |
| Claimed by | — |
| PR | — |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
A third standing human pet, the Chibi girl, in the same 32 x 48 chibi style as the Chibi boy and the Coat boy, packed into the sprite atlas so GAME-053 can seed it.

## Scope reference
Spec VIS-08 *Art*; D234; D223 as amended (32 x 48 human pet cell); D138 (Claude draws, Ming reviews); OQ-252 (frame set).

## Scope
- Grids, legend and bands for `chibi_girl` in `scripts/sprites/pets.mjs`; 16 exports `assets/art/export/pet.chibi_girl.*.png`; `pnpm sprites:pack --keep-atlas`; 16 registry keys.
- Look and rest pose as in D234; `sleep` = lying down, eyes closed.
- `reference/concept.webp` is a concept reference only: original art, not traced.
- `docs/art/style-guide.md` pet section.

## Out of scope
- Seeding (GAME-053): until then the pet is in the atlas but no org can buy it. Renderer changes; the other 10 pets' frames.

## Acceptance criteria
- [ ] 16 frames (OQ-252 frame set) in the D223 cells, in the committed atlas.
- [ ] Stands and walks upright, taller than the owner's character, readable on light and dark; every pixel outlined.
- [ ] No other atlas frame changes (fixture of the pre-GAME-052 atlas).
- [x] Ming reviews the preview and the in-map screenshot before merge (D138); the answer is recorded here.

## Test plan
- Vitest: `scripts/sprites/pets.test.ts` (human-pet suite plus `chibi girl`), `committed-atlas.test.ts`.
- Manual (Ming): `screenshots/girl-preview.png`, `screenshots/girl-map.png`.

## Notes / answers from Ming
- 2026-12-22: "tôi muốn thêm pet dạng con người nhưng mà là nữ"; reference picture sent; name "Chibi girl"; rest pose question skipped (default: as in the picture).
- 2026-12-22 Ming (D138 review of girl-preview.png and girl-map.png): "Duyệt hình, mở PR" — art approved as drawn, including the rest pose.

## Handoff
- 2026-12-22 — claude — REVIEW: drawn on `claude/epic-newton-sebipk`; format, typecheck, layers and `pnpm test` green (11055 passed); `pnpm build` and the reviewer agent not run. Waiting for Ming's art review (D138). The board rows for GAME-052 and GAME-053 are not on `main` yet.
