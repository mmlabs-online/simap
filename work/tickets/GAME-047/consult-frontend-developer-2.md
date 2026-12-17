# Consult 2 — frontend-developer (GAME-047, larger cell after Ming's size change)

## Findings (code read-only; nothing run)
The renderer is mostly size-agnostic; the art pipeline and tests are the main work.

**Renderer**
- `pet.ts` `petOps` / `petPoseOps` place each frame at `tileX*TILE + f.anchor[0] + dx`, `tileY*TILE + f.anchor[1]`; the anchor comes from the atlas frame. A 32x48 cell with anchor [16,48] (feet bottom-centre) needs no code change. The shadow is a separate 16 px `pet.shadow` frame: it would look small under a 36-40 px boy (ship a wider `pet.chibi_boy` shadow or accept it).
- Overlap and rest tiles: `OVERLAP_DX` is ±8 px (OQ-253), assuming a 16 px pet on a 32 px tile; a 32-px-wide cell fills the tile. Beside the owner, a pet taller than the owner covers shoulder and head. Pets sort before characters on a baseY tie (`kindRank` pet=0), so the owner draws on top. Check the "behind" tile (GAME-041.1) and the beside-the-chair rest next to a desk: a 40 px pet pokes above the desk and may be cut by occluder masks (masks use op rects, so they adapt; needs visual checks in busy-room). Whether a tall pet gets a larger `dx` or a different rest tile is a design choice.
- `pet-hit.ts` boxes come from the painters' ops: they follow the new size (minimum size and clamp exist).
- Zzz (depth.ts ~112) uses the sleep ops rect: adapts.
- GAME-046 fly code is butterfly-only; Chibi boy already in the not-flying test list.
- `PetHearts.tsx`: check the heart position does not hard-code 16.

**Art pipeline (`scripts/sprites/pets.mjs`)**
- `SIZE = 16` is global (l.23); helpers assume 16: bottom-aligned padding (l.338), `rowsEndingAt` (l.402), right-padding to 16 (l.127), frame readers (l.813-869), contact-sheet tile `over(t, frame, 8, 16)` (l.907). Make the cell per pet, e.g. `PET_CELL = { default: [16,16], chibi_boy: [32,48] }`, anchor `[w/2, h]`. Starter pets stay byte-identical (fixture `atlas-before-game-047.json`).
- The boy at 36-40 px needs 32 x 48 grids: a full redraw (attempt 1's 16 px grid cannot be scaled). `PET_BANDS.chibi_boy` redone.
- Pack/atlas: 16 frames of 32x48 ≈ 24k px ≈ 25 rows of 1024; check the pack handles variable sizes; update `OFFICE_ATLAS_VERSION` (`src/ui/announcements/officeScene.ts`) and `registry.test.ts`.
- Tests assuming 16x16: `pets.test.ts` (~7 hits), `committed-atlas.test.ts` totals. `keys.json` and the golden snapshot list keys only.

**Picker, Characters, previews**
- `pixel-look-preview.ts` builds the box from `frame.w/h`; `besidePet` bottom-aligns with `Math.max(character.height, pet.height)`, so a 48 px pet grows the box. Check `LookStage`, `PixelLookPicker`, `characters-state`, WornGrid for fixed-height stage / clipping assumptions (screenshot).
- `petSheetGrid` / `PET_GRID_*` (GAME-043 upload dialog) are for uploads.

**Uploaded-pet template (GAME-043)**
- `PET_CELL = 16` (template.mjs l.58) and `PET_SHEET_ANCHOR = [8,16]` (wardrobe-template.ts l.22) stay 16x16; changing them breaks existing sheets and tests. The built-in Chibi boy does not go through uploads.

## Recommendations
1. Per-pet cell size and anchor in `pets.mjs`: default 16x16; `chibi_boy` 32x48, anchor at the feet. Fixture stays green.
2. Redraw the boy at ~36-40 px; re-derive `PET_BANDS.chibi_boy`.
3. No renderer code change unless visual checks show a problem; busy-room check with the boy beside a chair, at a desk, standing and sleeping; screenshots for the PR.
4. Upload template stays 16x16.
5. Tests: per-pet cell in `pets.test.ts`, committed-atlas totals, registry count, `OFFICE_ATLAS_VERSION`.

## Risks
- Overlap with owner and desk at rest tiles (may need bigger `dx` / other rest tile, OQ-253).
- Shadow too small.
- Atlas growth and version bump.
- Picker stage height with a pet taller than the character.
- 32x48 hand-drawn grids are time-consuming; effort M-L.

## Open questions
- At the beside-chair rest, may the boy overlap the owner, or stand behind / farther away?
- Larger shadow for this pet?
- Walk frames per direction as before; wave pose kept for the standing/sitting owner ("Vẫy hai tay")?

## Size
Splitting optional: one ticket if the renderer needs no change (a per-pet cell constant plus tests). Split into 047a (per-pet cell support, pack, tests) and 047b (art + renderer checks) only if visual checks need renderer changes. Treat as M-L.
