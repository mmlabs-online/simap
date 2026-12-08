Status: READY

# Plan — SIM-111.3: Maps draw a seat set's own art before the item's art

## Scope summary
- `docs/spec-v1.md:749-751` (LAY-07 phase 2): "**Per-set art.** A set may carry its own art per direction for its desk
  and its chair, with the LAY-07 custom image rules; fallback: set art → the item's art (then the "Art per item"
  order)."
- `docs/spec-v1.md:615-618` ("Art per item"): "Fallback order for each direction of an item: custom image → chosen
  package sprite → the library's ..." and `:666-668`: "a custom image is drawn 1:1 in room pixels ... never rotated
  ... A custom image that cannot be loaded falls back the same way."
- `work/decisions.md:114` D107 (2): "per-set art per direction with fallback to the item art."
- `work/tickets/SIM-111/plan.md:294-301` (Split proposal, S3): "`LayoutResponse.seatSetArt` (one extra plain select in
  `src/server/layout/layout.ts`, no lock), `map-view.ts` parse; `setImageId/parseSetImageId` ...; `resolveItemArt`
  optional set-art step before the item image, guarded by `imageFits`; `placement.ts` passes set art for the
  desk/anchor and the chair (same `parts.spot.dir`); `placedArtEntries` adds set entries; `catalog-images.ts` ...
  branch on `set:` before the device-type fallback; wiring in `RoomMap`, `CheckinPage`, `LayoutEditor`/`EditorCanvas`
  (editor reads `SeatSetDto.art`); palette swatch (Q3). Tests incl. "Standard / no set art gives the identical draw
  list"."
- Ming's answers for SIM-111 (`work/tickets/SIM-111/ticket.md:44`, defaults accepted 2026-12-03) that apply here:
  Q7 "art kept on mode/desk/chair change" (art of a role the mode does not use is kept but **not drawn**, SIM-111
  plan:254-256); Q8 "palette swatch shows set art (SIM-111.3)"; Q9 "hidden sets keep their art"; Q10 "Standard set may
  have art"; Q12 "directions follow artDirAllowed".

### Facts that shape this plan
- S1 is merged: `SeatSetDto.art?` (`src/lib/seat-sets/types.ts:26`), `loadSetArt(db, scope, ids)` (one plain select,
  org-scoped, `src/server/seat-sets/seat-sets.ts:36-54`), `setArtFromRows`, `SET_ART_ITEM` (`src/lib/seat-sets/art.ts`).
  SIM-110 and SIM-112 are MERGED (`work/backlog.md:240,242`).
- **Import rule:** `src/lib/sprites/item-art.ts:6-7` must not import `map-items/art`, `library` or `./placement`.
  `src/lib/seat-sets/art.ts` imports `map-items/art` and `library`, so neither `item-art.ts` nor `placement.ts` may
  import it. The role that is drawn is derived from the seat's shape instead (anchor role = `chair` when
  `shape.mode === "chair"`, else `desk`; the chair role is drawn only in `desk_chair`), which is exactly
  `setArtRoleUsed` without the import (Q7: unused-role art is never drawn nor preloaded).
- **Size guard agrees with upload:** a set desk is always the fixed-size 2 x 1 `desk.single` row, so at rotation 90/270
  `itemBox` gives `[1,2]` and `itemArtDir` gives `e`/`w`; upload uses `sizeFor("e"|"w", 2, 1) = [1,2]`
  (`src/lib/map-items/art.ts:11-12`). `imageFits(row, box, size)` (`item-art.ts:52-64`) therefore accepts exactly the
  images upload accepted (answers api consult open question 4).
- **Chair direction:** draw uses `parts.spot.dir` (`placement.ts:560`) = `OPPOSITE[deskDir]` (`seat-parts.ts:72`),
  with `deskDir = REGISTRY[found.key].dir ?? ROTATION_TO_DIR[rotation]` (`placement.ts:547`); `resolveFrameKey`
  (`frame-key.ts:8-13`) only returns a directional key whose dir equals the rotation's, so deskDir =
  `ROTATION_DIR[rotation]` and preload's `OPPOSITE[ROTATION_DIR[rotation]]` (`item-art.ts:127`) is the same. Preload
  gets a named helper `seatChairArtDir(rotation)` and a test asserts it equals the drawn chair's dir for all 4
  rotations, so the two cannot drift silently.
- The editor draft strips `setId` from shapes (`draftShapes`, `src/lib/layout-editor/seat-sets.ts:22-30`), and
  `buildDrawList`'s `shapes` is `Record<string, SeatShape>`. So set art reaches drawing as a **separate per-seat map**
  `seatArt: Record<seatId, {setId, art}>`; `SeatShapeRef` and `shapes` stay unchanged (consult advice, no leak into
  saves).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Maps draw set art first, then the item's art, then the existing fallback. | `item-art.test.ts › resolveItemArt with set art › a fitting set image wins over the item image, sprite and library frame`; `› without a set image the item chain is unchanged`. `placement.test.ts › set art (SIM-111.3) › desk_chair seat: desk op src = set:<id>\|desk\|<dir> and chair op src = set:<id>\|chair\|<chairDir>, for rotations 0/90/180/270`; `› chair-only seat: the anchor uses the chair role`; `› desk-only set: chair art is ignored`. Server: `layout.db.test.ts › seatSetArt: art of the sets seats use, hidden set included, other org never`. Parse: `map-view.test.ts › seatSetArt …`. Wiring: `pnpm typecheck` green; manual local run (see AC 3). |
| 2 | A wrong-size or missing set image falls through to the item's art. | `item-art.test.ts › resolveItemArt with set art › a wrong-size set image falls through to the item image`; `› a set image not decoded yet (size null) falls through to the item image`; `› hasImage false is never looked up`. `placement.test.ts › set art › a wrong-size set desk image draws the item art`. |
| 3 | A Standard room with no set art draws exactly as before. | `placement.test.ts › set art › Standard seats with no seatArt, with an empty seatArt, and with a Standard set whose art has no image give a toEqual draw list` and `› the setImage callback is never called when no set has an image`. `item-art.test.ts › placedArtEntries with seatArt › no set images gives the same entries as before`. `layout.db.test.ts › runs begin, … then commit` keeps `toHaveLength(7)` (room without seats: no extra query). Every existing placement / item-art / map-view / catalog-images test stays green unchanged. Manual: `pnpm dev`, open a Standard room's check-in map and the editor: identical to `main`. |

## Ming verification after merge
- After SIM-111.2 is merged too: upload a desk and chair image per direction for a non-Standard set in Map items, then
  open a room with seats of that set (check-in map and editor, rotate a seat): the set art shows in every direction,
  the palette swatch shows it; remove one image and that direction shows the item art again. A Standard room with no
  Standard art looks unchanged. (Needs the hosted Google Drive; locally only the fallback path can be seen without Drive.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/item-art.ts` | `setImageId(setId, role, dir)` → `set:<id>\|<role>\|<dir>` and strict `parseSetImageId` (only if SIM-111.2 has not already added them, same signatures; see Assumptions). New types `SeatArtRef = {setId: string; art: SeatSetArtDto}`, `SetArtEntry = {id; setId; role; dir; hasImage: true; imageVersion}`, `ArtImageEntry = ItemArtEntry \| SetArtEntry`. New `setArtImage(ref \| undefined, role, dir): {id, version} \| null` (only when `art[role][dir].hasImage`). New `seatChairArtDir(rotation)`. New `seatArtBySeat(shapes: Record<seatId, SeatShapeRef>, setArt: Record<setId, SeatSetArtDto> \| undefined): Record<seatId, SeatArtRef>`. `resolveItemArt` gains optional `set?: {id; version; size: ItemImageSize \| null}` tried first (`size && imageFits(item, box, size)`), else the existing chain unchanged (`:70-101`). `placedArtEntries` gains optional 4th arg `seatArt?: Record<seatId, SeatArtRef>` and returns `ArtImageEntry[]`; for each seat with a row it adds the set entry for the anchor role at `itemArtDir(row, rotation)` and, in `desk_chair`, the chair-role entry at `seatChairArtDir(rotation)` (`:104-130`); dedupe by id. Only type imports (`@/lib/seat-sets/types`, `shape`), import rule kept. | AC 1, 2, 3; one rule for draw and preload. | No |
| `src/lib/sprites/item-art.test.ts` | New `describe("resolveItemArt with set art")`, `describe("placedArtEntries with seatArt")`, set id cases in `describe("image ids")` (`:243`). | R5. | No |
| `src/lib/sprites/placement.ts` | `buildDrawList` `art` (`:198-213`) gains `seatArt?: Readonly<Record<string, SeatArtRef>>` and `setImage?: (id: string, version: number) => ItemImageSize \| null` (default `() => null`). `addRowItem` (`:315-332`) gains an optional `set?: {id; version} \| null`; it calls `setImage` only when given and passes `set: {..., size}` to `resolveItemArt`. Seat loop: desk/anchor call (`:525-533`) passes `setArtImage(seatArt[seat.id], shape.mode === "chair" ? "chair" : "desk", itemArtDir(row, rotation))`; chair call (`:556-564`) passes `setArtImage(seatArt[seat.id], "chair", parts.spot.dir)`. The `!row` branch (`:534-546`) and fixtures/floors are untouched. The `shape` lookup moves above the desk call (it is only read). | AC 1, 2, 3. | No |
| `src/lib/sprites/placement.test.ts` | New `describe("set art (SIM-111.3)")` (tests below). | R5. | No |
| `src/lib/sprites/layout.ts` | `LayoutResponse` (`:67-81`) gains `seatSetArt?: Record<string, SeatSetArtDto>` (doc: art of the sets the seats use, by set id; always sent since SIM-111.3; absent from a previous-image server). | Contract (AC 1). | No |
| `src/server/layout/layout.ts` | After `seatShapes` (`:111-117`): `const setIds = unique non-null setId of seatShapes`; `const seatSetArt = Object.fromEntries(await loadSetArt(c, scope, setIds))` (plain select, no lock, no query when `setIds` is empty); add `seatSetArt` to the returned object (`:252-263`). Import `loadSetArt` from `@/server/seat-sets/seat-sets`. | AC 1 for map and check-in; R6 (scoped `org_id = $1`). | No |
| `src/server/layout/layout.db.test.ts` | New tests in `describe("seat sets in the layout (db)")` (`:1235`). | R5, R6. | No |
| `src/lib/sprites/map-view.ts` | `MapView.seatSetArt?: Record<string, SeatSetArtDto>`; parse in `toMapView` (`:145-152` pattern): only set ids that appear in the parsed `seatShapes`; each value built from `emptySetArt`-like defaults with `hasImage` boolean and `imageVersion` non-negative integer, unknown roles/dirs ignored, non-object → skipped; missing → `{}`. Local helper (no import of `seat-sets/art`, which pulls `library`; `map-view` stays light). | AC 1; tolerant of previous server. | No |
| `src/lib/sprites/map-view.test.ts` | Parser tests. | R5. | No |
| `src/ui/roomlayout/catalog-images.ts` | Add `sizeOf(id, version)` (generic natural size); `itemSize` becomes `sizeOf(itemImageId(key, dir), version)`; `CatalogImages` type gains `sizeOf`; `sync` items param typed `readonly ArtImageEntry[]` (`:76`). Stale set entries are dropped by the existing `decoded` cleanup (`:85`). | Size for the guard; preload of set images. | No |
| `src/ui/roomlayout/catalog-images.test.ts` | `sizeOf` and set-entry sync tests. | R5. | No |
| `src/ui/roomlayout/useCatalogImages.ts` | `items?: readonly ArtImageEntry[]`; `load` branches `parseSetImageId(id)` → `seatSetsApi.getArtImage(setId, role, dir)` **before** the item and device-type branches (`:32-37`); returned memo adds `sizeOf`. | Load set images through the bearer API; never hit the device-type API with a set id. | No |
| `src/ui/mapItems/seat-sets-api.ts` | `getArtImage(id, role, dir)` (GET `/api/seat-sets/<id>/art/<role>/<dir>/image`, `image/png` check, mirror `map-items-api.ts:89-97`) — **only if SIM-111.2 did not add it** (it plans to, see Assumptions). | Image loader. | No |
| `src/ui/roomlayout/RoomMap.tsx` | New prop `seatSetArt?: Readonly<Record<string, SeatSetArtDto>>`; memo `seatArt = seatArtBySeat(seatShapes ?? {}, seatSetArt)`; `buildDrawList` art adds `seatArt, setImage: catalogImages?.sizeOf` (`:302-325`, add deps). | AC 1 on the map. | No |
| `src/ui/roomlayout/RoomMapSection.tsx` | Pass `seatSetArt={view.seatSetArt}` (`:103-118`). | Wiring. | No |
| `src/ui/checkin/CheckinPage.tsx` | `placedArtEntries(..., mapView.seatShapes, seatArtBySeat(mapView.seatShapes ?? {}, mapView.seatSetArt))` (`:132-136`). | Preload on check-in. | No |
| `src/lib/layout-editor/seat-sets.ts` | New `draftSeatArt(draft, sets): Record<seatKey, SeatArtRef>`: per draft seat (`seatId ?? key`, as `draftShapes`), the set `seatSetOf(i).setId ?? default set id`, art from that `SeatSetDto.art`; a set without `art` or without any image is left out. | Editor draws by the **draft** seat's set (preview not stale after a switch). | No |
| `src/lib/layout-editor/seat-sets.test.ts` | `draftSeatArt` tests. | R5. | No |
| `src/lib/layout-editor/palette.ts` | New `seatSetSwatch(ref: SeatShapeRef, art: SeatSetArtDto \| undefined, role, size: (id, version) => ItemImageSize \| null): {id; version} \| null` (dir `s`, box desk `[2,1]` / chair `[1,1]`, `imageFits`; role must be used by `ref`'s mode) and `seatSetSwatchEntries(sets): SetArtEntry[]` (the `s` image of each used role of each visible set with art). | Q8 palette swatch shows set art. | No |
| `src/lib/layout-editor/palette.test.ts` | Swatch helper tests. | R5. | No |
| `src/ui/roomlayout/ItemSwatch.tsx` | Optional prop `override?: {id; version} \| null`: when `catalogImages.source(id, version)` is ready, draw it via `ImageSwatch`; else today's behaviour (`:34-63`). | Swatch. | No |
| `src/ui/roomlayout/Palette.tsx` | `PaletteProps.setArt?: Readonly<Record<string, SeatSetArtDto>>`; `SeatPreview` (`:38-63`) passes `override={seatSetSwatch(set, setArt[set.setId], role, catalogImages.sizeOf)}` per key (desk key → `desk`, chair key → `chair`). | Swatch. | No |
| `src/ui/roomlayout/LayoutEditor.tsx` | Memo `seatArt = draftSeatArt(state.history.present, seatSets.items)`; `placedArtEntries(..., draftShapes(...), seatArt)` plus `seatSetSwatchEntries(seatSets.items)` in `entries` (`:108-126`, dedupe by id, `entriesKey` unchanged logic); pass `seatArt` to `EditorCanvas`, `setArt` (by id from `seatSets.items`) to `Palette`; `onArtEntries` type `ArtImageEntry[]` (`:56`). | Editor draw + preload + swatch. | No |
| `src/ui/roomlayout/EditorCanvas.tsx` | Prop `seatArt?: Readonly<Record<string, SeatArtRef>>`; `buildDrawList` art adds `seatArt, setImage: catalogImages?.sizeOf` (`:91-104`, add `seatArt` dep). | Editor draw. | No |
| `src/ui/roomlayout/LayoutEditorPage.tsx` | `ItemArtEntry` → `ArtImageEntry` (`:5`, `:64`). | Type follows. | No |

## Data model / migration
None (S1 created `seat_set_art`; this ticket only reads it).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/rooms/{id}/layout` (and the layout in the save response, same `readLayoutRows`) | unchanged | **additive** `seatSetArt: { [setId]: { desk: {n,e,s,w: {hasImage, imageVersion}}, chair: {…} } }` — sets referenced by `seatShapes` that have at least one art row (hidden sets included, Q9); `{}` when none | unchanged | unchanged (any member; auth wrapper as today, no new 401/403 path, R7) |

No new endpoint. The client uses the existing S1 `GET /api/seat-sets/{id}/art/{role}/{dir}/image`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `item-art.test.ts › resolveItemArt with set art › a fitting set image wins over the item image, sprite and library frame` | AC 1 |
| `… › a wrong-size set image falls through to the item image` (desk 64x32 at rotation 90 → item image) | AC 2 |
| `… › a set image not decoded yet (size null) falls through to the item image; with no item image to the library frame` | AC 2 |
| `… › desk set image at rotation 90/270 fits only as 32 x 64 (to 32 x 96)` | guard agrees with upload |
| `item-art.test.ts › image ids › setImageId / parseSetImageId round trip; parseSetImageId rejects item ids, unknown role or dir, missing parts; parseItemImageId rejects set ids` | ids (skip the parts SIM-111.2 already tests) |
| `item-art.test.ts › placedArtEntries with seatArt › no set images gives the same entries as before` | AC 3 |
| `… › desk_chair: desk entry at the rotation dir, chair entry at seatChairArtDir; deduped across seats of one set` | preload |
| `… › chair-only: one chair-role entry at the rotation dir; desk-only: chair art not preloaded` | Q7 |
| `item-art.test.ts › seatArtBySeat › maps setId to art; null setId and sets missing from setArt are absent` | wiring helper |
| `placement.test.ts › set art (SIM-111.3) › desk_chair seat: desk and chair ops use the set images, for rotations 0/90/180/270` | AC 1 |
| `… › the chair dir drawn equals seatChairArtDir(rotation) for all rotations (preload and draw agree)` | drift guard |
| `… › chair-only seat: the anchor uses the chair role` | role mapping |
| `… › desk-only set: chair art is ignored` | Q7 |
| `… › a wrong-size set desk image draws the item art` | AC 2 |
| `… › Standard seats with no seatArt, with an empty seatArt, and with a Standard set whose art has no image give a toEqual draw list` | AC 3 |
| `… › the setImage callback is never called when no set has an image` | AC 3 |
| `map-view.test.ts › seatSetArt: parsed for sets in seatShapes; missing or non-object gives {}; unknown role/dir ignored; bad hasImage/imageVersion entries default to no image; ids not in seatShapes dropped` | parse tolerance |
| `layout.db.test.ts › seatSetArt: art of the sets seats use (default set via NULL seat_set_id included), hidden set included, sets with no rows absent, other org's art never` | AC 1, R6, Q9 |
| `catalog-images.test.ts › sizeOf returns the natural size of a set entry for its version; null for another version; a set entry no longer synced is dropped` | cache |
| `seat-sets.test.ts › draftSeatArt: uses the draft seat's set (after a switch), null set uses the default set, sets without art are absent` | editor |
| `palette.test.ts › seatSetSwatch: set image when it fits at s, null when wrong size, not ready, or role unused; seatSetSwatchEntries lists only used roles of visible sets with an image` | Q8 |

## Approach
1. `item-art.ts`: ids (reuse SIM-111.2's if present), types, `setArtImage`, `seatChairArtDir`, `seatArtBySeat`,
   `resolveItemArt` `set` step, `placedArtEntries` 4th arg; tests first. Keep imports type-only (import rule, R1 lib → lib).
2. `placement.ts`: thread `seatArt` / `setImage` through `addRowItem`; tests incl. the toEqual Standard regression.
3. Server: `LayoutResponse.seatSetArt?`, `readLayoutRows` calls `loadSetArt` (R6: `org_id = $1`; plain select inside
   the caller's repeatable-read snapshot or save lock, no lock added; lock order stays seat_sets → seat_set_art for
   writers only). R7: no new refusal paths. DB tests.
4. `map-view.ts` parse + tests.
5. UI: `catalog-images` `sizeOf`, `useCatalogImages` `set:` branch first, `RoomMap`/`RoomMapSection`/`CheckinPage`
   wiring.
6. Editor: `draftSeatArt`, `seatSetSwatch(Entries)`, `LayoutEditor`/`EditorCanvas`/`Palette`/`ItemSwatch`/
   `LayoutEditorPage`.
7. Run Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db`
   locally if a DB is available (CI runs it). R1: helpers in `lib`, hooks/components in `ui`, only `layout.ts`
   (server) is reached via the existing route.
8. Manual: Standard room unchanged in check-in map and editor (AC 3).

## Specialist input used
- frontend R1 (separate `seatSetArt` map, optional, defensive parse, not in `SeatShapeRef`): **adopted**; parse also
  drops set ids not in `seatShapes`.
- frontend R2 / api R4 (`set:<id>|<role>|<dir>`, branch before device-type fallback): **adopted**; `sizeOf(id, v)`
  generic instead of a role-specific `setSize` (less code, same cache).
- frontend R3 / api R3 (optional set step in `resolveItemArt`, `imageFits` guard): **adopted**; the step takes a
  precomputed `size` so `resolveItemArt` keeps one image callback.
- frontend R3 role mapping via `setArtRoleUsed`: **adopted in effect, not by import** — `seat-sets/art.ts` imports
  `library`, forbidden for `item-art`/`placement`; role follows the shape (same truth table).
- frontend R4 / api R6 (one shared chair-direction rule): **adopted** as `seatChairArtDir` for preload plus an
  all-rotations test against the drawn `parts.spot.dir`; draw keeps `parts.spot.dir` so draw code is not changed for
  Standard rooms (AC 3).
- frontend R5 / api R7 (editor reads `SeatSetDto.art`, uses the draft seat's set; swatch with fixed boxes): **adopted**.
- frontend R6 / api R8 (identical draw list regression; Standard with no art): **adopted**.
- api R1 (`seat_set_id = any($2)`, reuse `setArtFromRows`): **adopted** by reusing `loadSetArt`, which does exactly that.
- api R5 open question (seat without catalog row): **decided** — no set art on the `!row` path (see Assumptions).
- api open question 4 (`mapItemImageFits` vs `imageFits` at 90/270): **answered** — they agree for the fixed 2 x 1
  desk (see Facts); a test pins it.
- frontend open question 3 (SIM-110 merged?): yes (`work/backlog.md:240`); its `placement.ts` changes are in the base.

## Assumptions
- **Overlap with SIM-111.2 (built first, same batch):** SIM-111.2 plans `setImageId` / `parseSetImageId` in
  `src/lib/sprites/item-art.ts` and `getArtImage(id, role, dir)` in `src/ui/mapItems/seat-sets-api.ts`
  (`work/tickets/SIM-111.2/consult-frontend-developer.md:16,25`). This ticket **reuses them as merged**; if SIM-111.2
  merged without them or with other names, the implementer adds them here with the signatures above (or uses
  SIM-111.2's names) and records it in impl-log. Expected rebase files: `item-art.ts`, `item-art.test.ts`,
  `seat-sets-api.ts` (+ test). SIM-111.2 may also extend `src/ui/mapItems/useMapItemImages.ts` / a set image cache;
  this ticket does not touch `useMapItemImages`.
- **Seat with no catalog row** (`placement.ts:534-546`): draws no set art (stays on the built-in frame path). Set desk
  and chair keys always have catalog rows after the seed, so this path is legacy-only.
- **Editor seat with no set** (`setId` null): uses the default set's art, matching the server, which resolves a NULL
  `seat_set_id` to the default set (`layout.ts:94-96`).
- **Standard set with art** (Q10) changes Standard rooms by design; AC 3 is tested with a Standard set that has no
  image.
- Art appears at the next layout load (spec `:669`); no live refresh when an Admin uploads in another tab.
- `LayoutResponse.seatSetArt` and `MapView.seatSetArt` are optional in TS (the server always sends it), so existing
  fixtures (`save.test.ts` mocks) stay valid.
- The layout-read statement count test (`layout.db.test.ts:453-462`, 7 statements) uses a room without seats, so
  `loadSetArt` issues no query there; a room with seats adds exactly one plain select.
- Size: about 450-550 changed lines (about half tests). If the diff grows past one review cycle, the palette swatch
  (palette.ts helpers, `Palette.tsx`, `ItemSwatch.tsx`) is the part to move to a follow-up (R4).

## Blocking questions
None.

## Split proposal
None (fallback split named in Assumptions: palette swatch as a follow-up if the diff grows).
