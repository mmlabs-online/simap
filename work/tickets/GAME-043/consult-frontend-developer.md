# Consult — frontend-developer — GAME-043 (2026-12-16)

## GAME-043 consult (frontend): admin-uploaded pets

Read-only; nothing run. Everything below comes from reading the code on `ticket/GAME-043` (= origin/main).

## Findings

**1. Slot widening is a wide change.** `UploadSlot = Exclude<WardrobeSlot,"pet">` (`src/lib/sprites/wardrobe.ts:8`) is used by many files:
- `wardrobe-template.ts`: `ROWS: Record<UploadSlot,...>`, and the layout code is hard-wired to 32 px cells and a 4-direction `DIRS`.
- `wardrobe-sheet-frames.ts`: `presentCells`, `sheetFrames`.
- `validate/wardrobe-sheet.ts`, `validate/wardrobe-upload.ts`, `server/wardrobe/sheet.ts`.
- `frame-source.ts` (`sheetLayer`), `roomlayout/wardrobe-sheets.ts` (`SheetEntry`), `lib/sprites/worn-sheets.ts` (`WornRef`).
- `ui/characters/*`: `wardrobe-upload.ts`, `useItemUpload.ts`, `item-sheet-state.ts`, `ItemList.tsx`, `copy/characters.ts` (`slotOne`).

Three things pin "no pets" in place:
- `UPLOAD_SLOTS` in `src/lib/wardrobe/types.ts:16`. It is also used by `ui/portal/pixel-look-api.ts:83` as a shape guard on the items DTO. Do not add `pet` to it blindly, because that guard would then require `items.pet` on the picker response (the DTO already has `pet`, so it is probably harmless, but check the test fixtures).
- `isUploadSlot` is used in four places:
  - `ItemList.tsx:245` and `:259` (Upload button and cap note).
  - `item-sheet-state.ts:10` (`sheetTarget`).
  - `sheet.ts:237` (replace refuses non-upload slots with 422 `not_allowed`).
  - `pixel-look-state.ts:70` (`pickerSheetRefs`).
- `ItemList.tsx:153`: Replace shows for `builtinKey === null`, so uploaded pets get it automatically.

**2. A pet is not a 32 px, 4-direction sheet.** Frame set (GAME-038, `itemKeys`, `pets.mjs`): 16 x 16 frames, walk s/e/n x 4, sit s/e/n, sleep. That is 12 + 3 + 1 = 16 cells, and `w` is the mirrored `e`.
- `wardrobe-template.ts` has module constants `CELL=32`, `PAD`, `LABEL`, `PX`, `PY`, `DIRS`. It needs a per-slot cell size and a pet row layout.
- It must stay in sync with `scripts/sprites/template.mjs`. `wardrobe-templates.test.ts` locks the two copies together. `scripts/sprites/wardrobe-templates.test.ts` is worth reading before editing.
- `isRequired()` treats a suffix containing `w` as optional. For pets there is no `w` column. `sleep` is a single non-directional cell. Every cell is required (16).
- Suggested layout: 4 columns x 4 rows. Rows 1 to 3 are walk s, e, n with frames 0 to 3. Row 4 is sit s, sit e, sit n, sleep. Cell = 16, with the same PAD/LABEL. Check that the label text fits in a 16 px-wide cell, since the font draws at x with the label above.
- With cell 16 and `PX` = 24, a 4-column sheet is 96 px wide. PNG size is far below 64 KB.
- **Size collision risk.** `isWardrobeTemplateSize` (`validate/wardrobe-upload.ts:53`, used by the replace route `sheet/route.ts:80`) is a slot-less header check over `UPLOAD_SLOTS` sizes. The pet size must be added to it. If pets joined `UPLOAD_SLOTS` it would pick this up. Either way, test it. The pet size must not equal another slot's size, or the slot-less header check loses meaning (the per-slot check still catches it).
- Template generation: add `pet` to `WARDROBE_KINDS` and a `pet` entry in `KINDS` in `template.mjs`. `renderTemplate` hard-codes `CELL`, `HEAD_GUIDE=[16,8]` and `FEET=[16,31]` guides. A pet needs its own cell size and guides: feet/anchor at [8,16], which is the pets.mjs convention, so the guide is x=8 and bottom edge. Note the anchor is 16 = just below the 16 px cell, i.e. bottom-centre.
- `pnpm sprites:template:wardrobe` then writes `public/wardrobe-templates/pet.png` and `pet.json`. These are committed outputs (CI checks them via `wardrobe-templates.test.ts`).
- `pet.json`'s sidecar needs the `kind: "pet"` entry for the test to lock.
- The shadow (`pet.shadow`) is shared, so the sheet needs no shadow cell. See open question 4.

**3. VIS-07 validator.** `validateWardrobeSheet` is already generic over `wardrobeTemplate(slot).cells`:
- **Required cells and transparency:** `missing_frame` and `background_not_transparent` work unchanged once the pet template exists. For pets all 16 cells are required. A pet frame that fills all 16 x 16 px with opaque pixels is a plausible mistake, so the background check helps.
- **Index colours:** the existing code refuses index colours only through the `recolourable` path (it demands them). The ticket says "refusing index colours for pets". This is a NEW check: a pet sheet with any pixel at alpha 255 matching `INDEX_COLOURS` should be refused. It needs a code. `no_index_colours` currently means "recolourable item lacks index colours", so reusing it for the opposite meaning would give a wrong message (`copy.errors.noIndex`).
- **Decision for planner:** either add a new 422 code (for example `index_colours_in_pet`), which needs `ApiErrorCode` in `lib/api/error`, the copy/`apiErrorMessage` map and the `SheetVerdict` union, or reuse `no_index_colours` with a pet-specific message. A distinct code is cleaner and keeps VIS-07 codes stable.
- The hasIndex scan already computes per-cell `hasIndex` (alpha 255 only). Reuse it, and for pets flag any cell with `hasIndex`.
- Ask what an "index colour" means for a pet in practice. Pet art is not recoloured, so the only reason to refuse is that those exact RGB values could be misread by the recolour pipeline. Does that rule matter for pets at all? Ming wrote it in the scope, so keep it.
- `recolourable` is false for pets (DB check `wardrobe_items_recolour_check` already forbids it).
- Server and browser use the same validator (`checkSheetBytes` in `server/wardrobe/sheet.ts:50` calls `wardrobeTemplate(slot)` and `decodePng(bytes, tpl)`). Check that `decodePng` takes `{width,height}` only (it is passed `tpl`).

**4. DB: probably no migration.**
- The slot check already includes `pet` (`20261216120000_wardrobe_pets.sql`).
- `source_check` (`num_nonnulls(builtin_key, image_drive_file_id)=1`) is satisfied by an uploaded pet with `builtin_key` null.
- `hair_mode` check is fine (null for non-headwear). `recolour_check` is fine. `price` check is fine.
- The `perSlot` cap uses `countSlot(slot)`. Pets count 4 builtin + uploads against `WARDROBE_LIMITS.perSlot`. Confirm that the cap leaves room (see `CHARACTER_OPTION_LIMITS.perList`).
- `createWardrobeItem` inserts `sort = max(sort)+1` per slot, so uploaded pets go to the end.
- R2 therefore likely needs no new migration. Say so explicitly in the plan, and add a DB test that proves a pet upload and replace insert and update fine.

**5. Create endpoint and validation query.** `validateWardrobeCreateQuery` accepts `slot` only from `UPLOAD_SLOTS`. For pets: no `recolourable` (422 `invalid_option` when `true`, already enforced for non-top/outfit), no `hairMode` (already enforced). The `POST /api/wardrobe-items` route needs a look too. I did not read it. Its header size check likely uses `isWardrobeTemplateSize`, or the slot's size.

**6. Admin dialog (`ItemUploadDialog.tsx`, `wardrobe-upload.ts`, `useItemUpload.ts`).**
- Template link is `/wardrobe-templates/${slot}.png`, so `pet.png` works as soon as the file exists.
- `copy.slotOne` is `Record<UploadSlot,string>` and needs `pet: "pet"`.
- `templateHint` says "the w column is optional (it mirrors e)". That text is wrong for pets (no `w` column, all cells required). Make it slot-aware (a `templateHintPet(w,h)`), and the same for `errors.missingFrame`, which also mentions the `w` column.
- Name field: shown in create mode for all slots. The recolourable and hairMode controls are conditional and stay hidden for pets.
- Preview (`previewCaption`, two `<img>` at 1x and 2x, `tpl.width*scale`): works at any size, but 96 x 96 at 1x is tiny. Add scales 4x or 6x for pets, or make the scales slot-dependent.
- **Worn grid.** `useWornPreview` and `WornGrid` build a grid of the sample character wearing the item. For a pet that is meaningless (`lookWithItem` returns base for pets). Replace it with a pet preview: the sample character plus pet via `besidePet`/`petOps`, or a grid of the pet's own frames (walk s/e/n x 4, sit, sleep) at 2x. A simple choice is a sheet-frame grid built from `sheetFrames` plus `petOps` over a merged atlas. `draftPreview` returns `item.slot: UploadSlot`. Widening it to pets means `lookWithItem` handles the `pet` case (already returns `base`) and `useWornPreview` must branch on `slot === "pet"`. Keep the "unchecked/loading/failed" states as they are.
- `copy.worn.heading`/`caption`/`poses`/`dirs` are character-specific. A `worn.pet` copy block is needed (heading "Your pet", poses Walk 1 to 4, Sit, Sleep).
- `canPreviewItem` (`characters-state.ts:264`) returns false for any pet with `builtinKey === null`. It must become true for an uploaded pet (`imageVersion !== null`), or the Preview button in `ItemList` and the sample draw stay blocked. Update the doc comment too.
- `sampleLook` line 222: `pet: item.slot === "pet" ? \`pet.${item.builtinKey}\` : null` gives `pet.null` for an upload. Use `previewItemKey(item, version)`, i.e. `pet.u-<id>-<version>`. `previewItemKey` already returns `builtinKey ?? uploadedItemKey(id, version)`.
- `useItemSheet`/`sheetTarget` (item-sheet-state.ts): drop the `isUploadSlot` gate for pets, so the selected uploaded pet's sheet is fetched. `CharactersPage.tsx:156` merges `sheet.layer` into the atlas via `withSheets`, which then feeds `samplePreview(...pet)`. This path works once the layer has pet frames.
- `uploadOutcome`/`uploadErrorMessage`: `badSize` uses `wardrobeTemplate(slot)`, so it follows the pet size automatically. New code needs the new error message.
- Dialog title: `titleCreate(slotName)` gives "Upload a pet item". Acceptable; "Upload a pet" would be nicer. This is optional copy.
- Replace dialog `keepsNote` mentions "hair mode and whether recolourable". Fine for pets, but trim it for pets.
- `uploadGate` and `createQuery` need no pet branches (name only; licence).
- Other places that special-case: `replaceForm` comment says "a pet is builtin and never has the button" and `UploadItem` comment says "never a pet". Update them.

**7. Drawing an uploaded pet: the key chain.**
- Draw key for pet: `pet.<builtinKey>` is stored/served today. `petOfStored` (`resolve.ts:147`) returns null when `row.builtinKey` is falsy, so an uploaded pet is not drawn anywhere (picker, layout API, maps) until it returns `pet.u-<id>-<version>`. This is the central change and it touches `lib/character-look/resolve.ts`.
- `isPetDrawKey` regex `^pet\.[a-z0-9][a-z0-9_-]{0,63}$` already accepts `pet.u-<uuid>-<ver>` (starts with `u`, hyphens ok, at most 48 chars).
- `petOfStored` needs the item's `imageVersion` (the uploaded draw key includes the version so the cache invalidates on replace). `LookOptions.items` rows already carry `imageVersion`. Note `characterOfStored` handles uploaded top/face the same way; mirror that.
- Server: `server/layout/layout.ts:247` calls `petOfStored` and adds `pet` to the seat view. No change there once the lib function is fixed. Watch that the layout query for `lookOpts.items` selects `image_version` for pets.
- Client sheet loading (the fetch/decode/layer path). The refs list is `uploadedRefsOf(looks)` (`lib/sprites/worn-sheets.ts`), which scans only `look.top/face/headwear`. Pets are not in `CharacterLook`. Seat views carry `pet` as a separate string (`map-view.ts:138`, `SeatView.pet`).
  - Options: (a) add a `uploadedPetRefsOf(petKeys)` helper that parses `pet.u-...` with `parseUploadedItemKey` after stripping `pet.`, producing `WornRef{slot:"pet"}`; (b) extend `uploadedRefsOf` to take pet keys. The callers are `RoomMap.tsx:218` (`Object.values(seatViews).map(v => v.character)`) and `CheckinPage.tsx:653`. Both must also pass `v.pet`.
  - `WornRef.slot` widens to include `"pet"` (`UploadSlot | "pet"`), and so do `SheetEntry`, `sheetLayer`'s item slot and `sheetFrames`' slot param. A cleaner way is a new type `SheetSlot = UploadSlot | "pet"` used by those sheet pipeline types, leaving `UploadSlot` (and `UPLOAD_SLOTS`) as is, if pets are intentionally kept apart from `isUploadSlot` callers. Planner must pick one; widening `UploadSlot` itself is the more uniform change, as the ticket says "Widen `UploadSlot` to pets".
  - `createWardrobeSheets.run` validates size via `wardrobeTemplate(slot)`, so it works for pets once the template exists. It also computes `presentCells(slot, pixels)`.
- Frame generation for a pet layer: `sheetFrames` has two branches (head layers and whole 32 px cell). Add a pet branch: frame rect = the cell rect (16 x 16), anchor `[8,16]` to match builtin `pet.*` frames in `public/sprites/office.json` (verified for `pet.cat_orange.sit.s`, anchor [8,16]). Keys: `pet.u-<id>-<ver>.walk.s.0` etc., which matches what `petFrameKey(prefix, cell)` produces from the prefix `pet.u-<id>-<ver>` (itemKeyPrefix with slot `pet` gives `pet.<id>`, and `sheetLayer` passes `item.key` as `id`, so `itemKeyPrefix({id: key, slot:"pet"})` = `pet.u-<id>-<ver>`; good, no change needed there).
- `w` direction: the mirrored-`e` fallback is a rendering behaviour. Check how `petFrameKey` and the map draw code handle `w` (`petFrameKey` takes `dir`; I did not verify it handles `w`). Since a pet sheet has no `w` cells, the map should flip `e`, as builtin pets do.
- `pet.shadow` is a base-atlas frame and stays available with `withSheets`, which keeps `base.manifest.frames`.
- Pet `preview` ops use `slot: "pet"` and take frames from the manifest with `w,h` from the frame. With `withSheets` the key maps to the sheet image via `atlas.sources`. This works in `PreviewCanvas` if the canvas uses `frameSource` (not `atlas.image` directly). Verify `PreviewCanvas`/the map painter uses `frameSource`. Worn-sheet rendering of tops proves the painter path works, but check the `slot:"pet"` ops path specifically.
- **Maps.** GAME-040 (maps) is being planned in parallel. I found no pet drawing in `RoomMap.tsx` or the roomlayout painter yet (`.pet` has no non-test hits in `src/ui/roomlayout`). Acceptance criterion 1 ("drawn on maps") therefore depends on GAME-040's draw path. Plan the contract so it works with either: the seat view's `pet` is the draw key string (`pet.u-<id>-<ver>`), and GAME-040 must call `uploadedPetRefs`/`wornLayers` (or equivalents) with the pet key. Coordinate: ask the orchestrator whether GAME-040 will pass `v.pet` into the sheet refs, or whether GAME-043 owns that wiring. I recommend GAME-043 provides the lib helper (`uploadedRefsOf` accepting pet keys, or a sibling) and the `wornLayers` support, and GAME-040 consumes it.
- Picker: `pickerSheetRefs` (`pixel-look-state.ts:62`) lists only top/outfit/headwear/face. Add `pet` rows with `imageVersion !== null` that are offered (`list.pet`). Then `PetFigure` and `LookStage` (via `pickerPet`, `petOps`) draw from the merged atlas. `pickerPet` (line 305) must produce key `pet.u-<id>-<version>` for uploaded pets (it uses `petOfStored`; fixed by the lib change). The picker's atlas merge for sheets (via `wornLayers`) must get the pet refs.
- Offered pets list: `offered()` says "items only when they have art: a builtin key or an uploaded sheet". Check the pet branch of `offered()` (line ~110 to 142) handles `imageVersion !== null`.

**8. Price/hide parity (AC3).** Price, hide, rename and reorder live in generic item routes keyed by item id and slot, and `ItemList` row buttons show for all rows. Likely no code change. Add a test that an uploaded pet can be priced and hidden, and that a hidden uploaded pet that is worn is still drawn (`petOfStored` doc: "Hidden rows are drawn: they are worn"). The shop/unlock path (`wardrobe_unlocks`, `points/shop.ts`) looks pet-aware already (shop.test mentions pet). Verify it does not require `builtin_key`.

**9. Audit and security (AC2).** `createWardrobeItem` and `replaceWardrobeSheet` already audit (`wardrobe_item.create`, `wardrobe_item.sheet_replace`, meta includes slot, bytes and `licenceConfirmed`) and scope by org via `orgQuery`. Admin-only tier is set on the route. No change beyond the slot widening. Security review points:
- Slot comes from the validated query only, never from the file.
- Header check, PNG parse (no APNG), size, full decode and validator all run server-side before Drive upload. The Drive upload happens before the transaction, with orphan cleanup, as for other slots.
- Pet sheet is smaller than the 64 KB cap by design; keep the byte cap.
- `getWardrobeSheet` is readable by any org member for an item id (same as other sheets). Good for drawing other members' pets on maps.

## Recommendations
1. **Template (AC1).** Add a `pet` kind to `scripts/sprites/template.mjs` (16 px cells, 4 x 4 grid, anchor guide at [8,16], 16 required cells), add `pet` to `WARDROBE_KINDS`, regenerate `public/wardrobe-templates/pet.png/json` with `pnpm sprites:template:wardrobe`, and mirror the geometry in `src/lib/sprites/wardrobe-template.ts` with a per-slot cell size. Extend `wardrobe-templates.test.ts` to lock both.
2. **Slot widening.** Widen `UploadSlot` to include `pet` (as the ticket says), add `pet` to `UPLOAD_SLOTS`, and fix compile errors and the call sites in Finding 1. Verify `pixel-look-api.ts:83` and `pixel-look-state.ts:70` behave. `isWardrobeTemplateSize` then covers the pet size.
3. **Validator.** Add the pet-only index-colour refusal with its own 422 code and message. Add unit tests for the pet validator: pass, missing cell, opaque cell, index colour present, wrong size.
4. **Draw path.** Fix `petOfStored` to return `pet.u-<id>-<version>` for uploaded pets, add the pet branch to `sheetFrames` (16 x 16, anchor [8,16], keyed `<prefix>.<suffix>`), and add a pet-aware ref collector so `RoomMap`, `CheckinPage`, the picker and the Characters page load pet sheets. Agree the contract with GAME-040 up front.
5. **Characters page.** Update `canPreviewItem`, `sampleLook` (line 222), `sheetTarget`. Replace the worn grid in the dialog with a pet-frame preview for pets (new `worn.pet` copy, scale 4x or more).
6. **Copy** (`src/ui/copy/characters.ts`, D36). Add `slotOne.pet`, a pet `templateHint` (no `w` column, all cells required), a pet `missingFrame` message, the new index-colour error, and the dialog pet preview copy. Add the code to `apiErrorMessage` if it is generic.
7. **Tests.**
   - Unit: pet template geometry, validator, `sheetFrames` for pet, `petOfStored` uploaded case, `canPreviewItem`, `sampleLook`, dialog component tests (extend `ItemUploadDialog.test.tsx`).
   - DB: upload and replace via `pets.db.test.ts` or `wardrobe.db.test.ts`.
   - Manual: upload a sheet, see it in the dialog, the Characters preview, the picker, and a map once GAME-040 lands.
8. **R6/R7.** No new routes are needed, and the 401/403 rules are unaffected.

## Risks
- **GAME-040 overlap.** The "drawn on maps" acceptance criterion depends on map pet painting that does not exist on main yet. Risk of both tickets editing `RoomMap.tsx` and the `uploadedRefsOf` call sites. Agree the owner of the pet refs wiring.
- **Widening `UploadSlot` changes `Record<UploadSlot,...>` tables** (`ROWS`, `slotOne`) and may break the `pixel-look-api` shape guard and its test fixtures. Compile errors will point to all of them (`pnpm typecheck`).
- **Two copies of the template geometry** (script and lib). Mismatch is only caught by the test. Update both.
- **Cache key.** Uploaded draw keys embed the version, so replace is safe. A picker or layout response that omits `imageVersion` for pets would draw nothing (silent failure). Add a test.
- **Pet sheet with a non-transparent background** (all 256 px opaque) is refused by the existing transparency check. Good. A sheet missing `pet.shadow` is not an issue (shared).
- **Visual regressions.** The golden snapshots (`placement.golden.test.ts.snap`, `layout.golden.test.ts.snap`) include pet keys. Changing `petOfStored` output for builtin pets must not alter them.
- **Index-colour wording.** The existing `no_index_colours` code means the opposite; reuse would mislead admins.

## Open questions
1. Index colours: new distinct 422 code (recommended) or reuse `no_index_colours`? Ming's wording was only "refusing index colours for pets".
2. Should `UploadSlot` itself include `pet` (ticket says widen it), or should a separate sheet-slot type be used so `UPLOAD_SLOTS` consumers such as the picker DTO guard stay unaffected?
3. Who owns wiring pet sheet refs into the map painters: GAME-043 (lib helper plus `RoomMap`/`CheckinPage` call sites) or GAME-040?
4. Does the pet template need a `pet.shadow` guide cell? Recommendation: no, the shadow is shared and the template stays 16 cells.
5. Pet preview in the dialog: sample character plus pet beside it (like the Characters page), a grid of all 16 frames, or both? I recommend the frame grid (it proves every required cell) plus the beside-sample view.
6. Cap: pets share `WARDROBE_LIMITS.perSlot` with the 4 builtin pets. Acceptable?
7. How does the map painter handle direction `w` for pets (mirror `e`)? `petFrameKey` was only partly read; confirm before relying on a 16-cell sheet with no `w`.

Files read (absolute): `/home/user/simap/work/tickets/GAME-043/ticket.md`, `/home/user/simap/src/ui/characters/ItemUploadDialog.tsx`, `/home/user/simap/src/ui/characters/wardrobe-upload.ts`, `/home/user/simap/src/ui/characters/useItemUpload.ts`, `/home/user/simap/src/ui/characters/characters-state.ts`, `/home/user/simap/src/ui/characters/useItemSheet.ts`, `/home/user/simap/src/ui/characters/useWornPreview.ts`, `/home/user/simap/src/ui/characters/item-sheet-state.ts`, `/home/user/simap/src/ui/characters/ItemList.tsx`, `/home/user/simap/src/lib/sprites/wardrobe-template.ts`, `/home/user/simap/src/lib/sprites/wardrobe.ts`, `/home/user/simap/src/lib/sprites/wardrobe-sheet-frames.ts`, `/home/user/simap/src/lib/sprites/worn-sheets.ts`, `/home/user/simap/src/lib/validate/wardrobe-sheet.ts`, `/home/user/simap/src/lib/validate/wardrobe-upload.ts`, `/home/user/simap/src/lib/wardrobe/types.ts`, `/home/user/simap/src/lib/character-look/resolve.ts`, `/home/user/simap/src/server/wardrobe/sheet.ts`, `/home/user/simap/src/app/api/wardrobe-items/[id]/sheet/route.ts`, `/home/user/simap/src/ui/roomlayout/frame-source.ts`, `/home/user/simap/src/ui/roomlayout/wardrobe-sheets.ts`, `/home/user/simap/src/ui/roomlayout/worn-sheets.ts`, `/home/user/simap/src/ui/portal/pixel-look-preview.ts`, `/home/user/simap/src/ui/portal/pixel-look-state.ts`, `/home/user/simap/scripts/sprites/template.mjs`, `/home/user/simap/scripts/sprites/pets.mjs`, `/home/user/simap/src/ui/copy/characters.ts`, `/home/user/simap/db/migrations/20261216120000_wardrobe_pets.sql`.

Not read, so unverified: `POST /api/wardrobe-items` route, `PreviewCanvas`, `WornGrid`, `RoomMap` pet painting, the `offered()` pet branch, `lib/api/error` codes.
