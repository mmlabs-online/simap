# Impl log — SIM-111.3

## Attempt 1 — 2026-12-08

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/item-art.ts` | `SetArtEntry`/`ArtImageEntry`/`SeatArtRef`, `setArtImage`, `seatChairArtDir`, `seatArtBySeat`, `resolveItemArt` set step, `placedArtEntries` 4th arg. `setImageId`/`parseSetImageId` reused from SIM-111.2 (already merged, same signatures). |
| `src/lib/sprites/placement.ts` | `seatArt`/`setImage` art options, passed to desk/anchor and chair `addRowItem`. |
| `src/lib/sprites/layout.ts`, `src/lib/sprites/map-view.ts` | `seatSetArt` in `LayoutResponse` / `MapView` and a tolerant parser. |
| `src/server/layout/layout.ts` | `loadSetArt` for the sets the seats use (no query when no seat has a set). |
| `src/ui/roomlayout/catalog-images.ts`, `useCatalogImages.ts` | `sizeOf`; `set:` ids load through `seatSetsApi.getArtImage` before the item and device-type branches. `seat-sets-api.ts` already had `getArtImage` (SIM-111.2). |
| `src/ui/roomlayout/RoomMap.tsx`, `RoomMapSection.tsx`, `src/ui/checkin/CheckinPage.tsx` | Wiring for map and check-in preload. |
| `src/lib/layout-editor/seat-sets.ts` | `draftSeatArt`. |
| `src/lib/layout-editor/palette.ts`, `ItemSwatch.tsx`, `Palette.tsx` | Palette swatch shows set art (Q8). |
| `LayoutEditor.tsx`, `EditorCanvas.tsx`, `LayoutEditorPage.tsx` | Editor draw, preload, swatch entries, type rename. |
| tests: `item-art`, `placement`, `map-view`, `catalog-images`, `seat-sets`, `palette` (`.test.ts`), `layout.db.test.ts` | R5. |

### Tests added / changed
- item-art.test.ts › resolveItemArt with set art (5); seatArtBySeat and placedArtEntries with seatArt (4)
- placement.test.ts › set art (SIM-111.3) (7, incl. Standard toEqual regression, setImage never called, chair dir for all rotations)
- map-view.test.ts › toMapView seatSetArt (2); catalog-images.test.ts › sizeOf (1)
- seat-sets.test.ts › draftSeatArt (1); palette.test.ts › seat set swatches (2)
- layout.db.test.ts › seatSetArt (needs Postgres; not run here, CI runs `pnpm test:db`)

### Checks (actual output summary)
- typecheck: green (`next typegen && tsc --noEmit`, no errors); check:layers: "1687 files, no violations"
- format:check: "All matched files use the correct format."
- test: Test Files 671 passed | 1 skipped; Tests 6949 passed | 7 skipped (+ placement 100 passed after a test typing fix)
- build: exit 0
- test:db: not run (no Postgres in this sandbox)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Manual check of a Standard room in check-in and editor (AC 3) and set art with a real Drive image is left to Ming.

### Scope self-check
- Could the diff be smaller? No; about half is tests. The swatch part was kept (diff did not outgrow one review).
- Diff size: about +820 / -40 lines (24 files plus impl-log).
<<<<<<< HEAD

## Attempt 3 (REWORK 2, CI blocker)

- Fixed: `layout.db.test.ts` `addArt` inserted `drive_file_id 'file-1'`, which violates `seat_set_art_image_check` (`^[A-Za-z0-9_-]{10,200}$`). Now `'file-0123456789'`. Re-read the rest of the seatSetArt test: seat_sets rows (mode desk with desk_key, chair null; names distinct; default not hidden), role/dir values and image_version satisfy their constraints; no other change needed.
- Checks: format:check green; typecheck + check:layers "1687 files, no violations"; test Files 671 passed | 1 skipped, Tests 6949 passed | 7 skipped; build exit 0. test:db not run (no Postgres here).
- Out-of-plan files: none. Scope: one-line change.
=======
>>>>>>> origin/main
