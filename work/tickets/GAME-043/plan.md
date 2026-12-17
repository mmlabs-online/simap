Status: READY

# Plan — GAME-043: Admin-uploaded pets

## Scope summary
Spec `docs/spec-v1.md` VIS-08 *Phase 2* (line 2591):
> **Admin-uploaded pets.** A VIS-07-style template for slot `pet` (the phase 1 frame set and cell), with the VIS-07
> checks (PNG only, exact size, required cells, 64 KB, licence confirmation, Drive storage), no index colours (pets are
> never recolourable).

VIS-07 (lines 2505–2521), the rules this ticket reuses for slot `pet`:
> **Upload checks.** PNG only (no APNG: an `acTL` chunk is refused), exactly the template's size, transparent
> background, at most 64 KB; the header is checked on the server before any DB or Drive call. Every required cell must
> contain pixels: a missing required frame is refused with 422 `missing_frame` (naming the cells) … Refusals are 422, never 401/403 (R7).
> **Preview before save.** … from the local file, before it is uploaded.
> **Licence.** … without the confirmation the upload is refused (422 `licence_not_confirmed`). Who confirmed and when is stored and audited.
> **Storage.** As map item images (SIM-036.5): Google Drive, server-chosen file name, org-scoped … The Admin can replace an item's sheet (same checks); open maps show it at the next layout load.
> Uploaded items belong to their org and are worn only there (D137); they are hidden, never deleted.

Frame set and cell (phase 1, GAME-038): OQ-251 "pets are drawn in a 16 × 16 px cell at 1× map scale … feet at the
bottom centre"; OQ-252 "`walk` with 4 frames per direction for `s`, `e`, `n` (`w` mirrored …), `sit` with 1 frame for
`s`, `e`, `n`, and `sleep` with 1 frame … 12 + 3 + 1 = 16 frames per pet". Keys: "`pet.<key>.walk.e.0`,
`pet.<key>.sit.s`, `pet.<key>.sleep`" (VIS-08 *Art*). Builtin pet frames in `public/sprites/office.json` are 16 × 16
with anchor `[8,16]` (e.g. `pet.cat_orange.sit.s`, line 5908) and have no `w` frames.

D208 (7): "Admin-uploaded pets via a VIS-07-style template are phase 2 (Ming: "ok")"; D208 (4): pets are "never
recolourable". D137: uploaded items are org-scoped. VIS-08 *Starter set*: pets are repriced / hidden "like any item
(PTS-09)" (AC3). OQ-255: pets show on the check-in map, room maps with presence, the picker preview and the Characters
page only.

This plan supersedes VIS-08 phase 1 "**Not uploadable in phase 1.** The VIS-07 upload refuses slot `pet`" (line 2583);
the spec line is updated in this ticket (see Files).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1a | An Admin can download the pet template | `public/wardrobe-templates/pet.png` + `pet.json` exist and equal a fresh render (`scripts/sprites/wardrobe-templates.test.ts` › "equal a fresh render" now covers `pet`); the dialog link is `/wardrobe-templates/pet.png` (`ItemUploadDialog.test.tsx` › pet case). `pnpm test`. |
| 1b | … upload a valid sheet | Route test `wardrobe-sheet-routes.test.ts` › "slot=pet with a valid pet sheet reaches createWardrobeItem with slot pet"; DB test `sheet.db.test.ts` › "create pet: version 1, builtin_key null, hair_mode null, not recolourable, sort after the starter pets" (`pnpm test:db`, CI). |
| 1c | … see it previewed | Before save: `wardrobe-upload.test.ts` › "draftPreview for a pet gives the draft pet prefix and its present cells" and `pixel-look-preview.test.ts` › "petSheetGrid …"; `ItemUploadDialog.test.tsx` › "pet: shows the pet frame grid, not the sample character grid". After save: `characters-state.test.ts` › "canPreviewItem true for an uploaded pet; sampleLook gives pet.u-<id>-<gen>"; `item-sheet-state.test.ts` › "sheetTarget for an uploaded pet". Local run: `pnpm dev`, Configurations → Characters → Pets → Upload item, pick a filled template, see the frame grid, save, press Preview on the new row. |
| 1d | … and then drawn on maps | Data path verified here: `resolve.test.ts` › "petOfStored gives pet.u-<id>-<ver> for an uploaded pet" (server `layout.ts:247` sends it as `SeatView.pet`, `isPetDrawKey` accepts it: `resolve.test.ts` › "isPetDrawKey accepts pet.u-<uuid>-<ver>"); `worn-sheets.test.ts` (lib) › "uploadedRefsOf adds uploaded pet keys with slot pet; builtin and malformed pet keys add none"; `wardrobe-sheet-frames.test.ts` › "pet: 16 x 16 frames keyed <prefix>.<suffix> with anchor [8,16]"; `ui/roomlayout/worn-sheets.test.ts` › "wornLayers merges a ready pet sheet as pet.u-<id>-<ver>.* frames". **The pixels on a map need GAME-040** (its pet painter); verifiable locally only once GAME-040 is merged and this branch is rebased on it (see Assumptions). Picker preview: `pixel-look-state.test.ts` › "pickerSheetRefs includes an offered uploaded pet; pickerPet gives its uploaded key". |
| 2a | Invalid sheets are refused with the VIS-07 422 codes | `wardrobe-sheet.test.ts` (validator) pet cases: valid, `wrong_size`, `missing_frame` (cells), `background_not_transparent` (cells), `index_colours_not_allowed` (cells); `sheet.test.ts` › "checkSheetBytes pet: image_bad_size for a top-sized PNG, index_colours_not_allowed with cells"; route table in `wardrobe-sheet-routes.test.ts` adds pet rows (wrong size, missing frame, index colours, `recolourable=true` → `invalid_option`, `hairMode` → `invalid_option`, no licence → `licence_not_confirmed`, > 64 KB → `image_too_large`), all with the service and `getPool` not called. |
| 2b | Uploads are org-scoped (R6) and audited | `sheet.db.test.ts` › "create pet writes one wardrobe_item.create audit row with slot pet and licenceConfirmed"; › "replace pet bumps the version, deletes the old file and audits wardrobe_item.sheet_replace with slot pet"; › "replace of another org's uploaded pet is 404 with no Drive call"; › "replace of a builtin pet stays 422 not_allowed" (also the existing `pets.db.test.ts:255`). |
| 3 | Uploaded pets are priced and hidden like other pets | `sheet.db.test.ts` (or `pets.db.test.ts`) › "an uploaded pet is priced, hidden and shown through updateWardrobeItem, listed in slot pet, and a member unlocks it (points on)"; `pixel-look-state.test.ts` › "offered lists a visible uploaded pet with its price and lock; a hidden one is not offered unless owned or worn". |

## Ming verification after merge
- Upload a real pet sheet on the hosted service: the file lands in the org's Google Drive folder (server-chosen
  name), the item shows in Configurations → Characters → Pets, the sheet is served back (Preview) and the audit row
  exists. Drive is a hosted service, so the reviewer cannot check it.
- After GAME-040 is merged too: equip the uploaded pet as a member and see it beside the chair on a room map and on
  the check-in map, light and dark, at the same ground point as a starter pet.
- Look at the regenerated `public/wardrobe-templates/pet.png` (labels readable, rings and feet guide in place).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/wardrobe.ts` (l. 7–8) | `UploadSlot = WardrobeSlot`; doc comment "every slot (VIS-07; pets VIS-08 phase 2)". `BundledItem.slot` stays as is (type widens harmlessly). | Ticket: "Widen `UploadSlot` to pets" | No |
| `src/lib/wardrobe/types.ts` (l. 15–21) | Add `"pet"` to `UPLOAD_SLOTS`, update the comment. `isUploadSlot` stays (now true for every slot). | Create query, `isWardrobeTemplateSize`, picker guard all key on it | No |
| `src/lib/sprites/wardrobe-template.ts` (whole file, 66 lines) | Per-slot geometry: `{ cell, pitchX, pad, label, grid }`. Body/head slots unchanged (cell 32, pitch 40 × 48, columns s/e/n/w). Pet: cell 16, pad 4, label 8, **horizontal pitch 32** (cell at x = col·32 + 8, so 31 px labels like `walk.s.0` fit), vertical pitch 32 (y = row·32 + 12); fixed 4 × 4 grid: rows `walk.s.0..3`, `walk.e.0..3`, `walk.n.0..3`, then `sit.s`, `sit.e`, `sit.n`, `sleep`; sheet 128 × 128. All 16 cells required (`isRequired` already gives that). Export `PET_SHEET_ANCHOR = [8, 16]`. Remove the unused `WARDROBE_TEMPLATE_CELL/PAD/LABEL` exports only if nothing imports them (grep shows none outside this file). | Template per the GAME-038 frame set | No |
| `scripts/sprites/template.mjs` (l. 1–3, 36–127) | Add a pet template kind kept **out of** `templateKinds()` (the VIS-03 character kinds and their uniform-pitch tests stay untouched): `PET_CELL=16`, `PET_PAD_X=8`, `PET_PX=32`, `PET_PY=32`, `PET_FEET=[8,15]`, `PET_ROWS`; `export function templateKind(kind)` returns a VIS-03 kind or the pet kind; `renderTemplate` uses the kind's cell size and pitch and skips the head guide for pet (feet guide only); sidecar for pet: `{ kind: "pet", cell: 16, feet: [8,15], cells }` (other kinds' sidecars byte-identical). `WARDROBE_KINDS` gains `"pet"`. Update the header comment. | Downloadable template; must mirror the lib geometry | No |
| `public/wardrobe-templates/pet.png`, `public/wardrobe-templates/pet.json` (new, generated) | Output of `pnpm sprites:template:wardrobe`; commit as generated (JSON formatted by oxfmt like the others). Other four templates must come out unchanged. | AC1 "download the pet template" | No |
| `src/lib/validate/wardrobe-sheet.ts` (l. 15–22, 64–67) | Add code `index_colours_not_allowed` to the result union; for `slot === "pet"`, after the transparency check, refuse when any cell has `hasIndex`, with `cells` = labels of those cells. | Spec "no index colours (pets are never recolourable)" | No |
| `src/lib/validate/wardrobe-upload.ts` (l. 35–57) | No logic change needed (pet passes through `UPLOAD_SLOTS`; existing rules already give 422 `invalid_option` for `recolourable=true` and any `hairMode` on a pet). Update the doc comment of `isWardrobeTemplateSize`. | Create query accepts `slot=pet` | No |
| `src/lib/api/error.ts` (after l. 120) | Add `"index_colours_not_allowed"` to `ApiErrorCode`. | New 422 code | No |
| `src/ui/copy/api.ts` (after l. 141) | Generic message for `index_colours_not_allowed`. | Every `ApiErrorCode` has a message | No |
| `src/server/wardrobe/sheet.ts` (l. 29–35, 205–237) | Remove the now-dead `!isUploadSlot(cur.slot)` branch (l. 237) and its import; **keep** the `builtin_key !== null` → 422 `not_allowed` refusal (l. 236). Update the `cells` doc comment to include the new code. No other change: create/replace/get are slot-agnostic, org-scoped and audited. | Replace for uploaded pets; builtin pets stay refused | No (not under `src/server/http/**` or `auth*`) |
| `src/lib/character-look/resolve.ts` (l. 146–152) | `petOfStored`: key = `row.builtinKey ?? (row.imageVersion !== null ? uploadedItemKey(row.id, row.imageVersion) : null)`, then `itemKeyPrefix({ id: key, slot: "pet" })` → `pet.u-<uuid>-<ver>`. Doc comment updated. | Seat views, picker and layout need the uploaded draw key | No |
| `src/lib/sprites/worn-sheets.ts` (l. 5–25) | `uploadedRefsOf(looks, pets: Iterable<string \| null \| undefined> = [])`: for each pet key starting with `pet.`, `parseUploadedItemKey(key.slice(4))` → `{ id, version, slot: "pet" }`; builtin pet keys add none. Same dedupe and sort. | Sheet loading for pets on maps (owned by GAME-043) | No |
| `src/lib/sprites/wardrobe-sheet-frames.ts` (l. 34–74) | Pet branch in `sheetFrames`: the whole 16 × 16 cell rect, anchor `PET_SHEET_ANCHOR` (`[8,16]`, same as builtin pets), keyed `<keyPrefix>.<suffix>`. Doc comment updated. `presentCells` unchanged. | Uploaded pet frames must stand on the same ground point as builtin pets | No |
| `src/ui/roomlayout/RoomMap.tsx` (l. 217–220 only) | Pass the seat views' pets: `uploadedRefsOf(views.map((v) => v.character), views.map((v) => v.pet))` with `views = Object.values(seatViews)`. Nothing else in this file. | Map atlas gets uploaded pet frames (check-in map and room maps both render `RoomMap`) | No |
| `src/ui/roomlayout/frame-source.ts`, `src/ui/roomlayout/wardrobe-sheets.ts`, `src/ui/roomlayout/worn-sheets.ts` | Comment touch only if a comment says "never a pet"; types widen through `UploadSlot`. Expected: no code change. | Sheet pipeline slot widening (compiler confirms) | No |
| `src/ui/portal/pixel-look-state.ts` (l. 61–74) | `pickerSheetRefs`: rows also from `items.pet`, wanted ids also from `list.pet`; comment updated. | Picker cards and preview draw an uploaded pet | No |
| `src/ui/characters/characters-state.ts` (l. 217–223, 263–267) | `canPreviewItem` for pet: `builtinKey !== null \|\| imageVersion !== null`; `sampleLook` pet key `itemKeyPrefix({ id: previewItemKey(item, version), slot: "pet" })`. Doc comments updated. | Characters page preview of a saved uploaded pet | No |
| `src/ui/characters/item-sheet-state.ts` | No code change expected (gate passes once widened); update the doc comment. | — | No |
| `src/ui/characters/wardrobe-upload.ts` (l. 57–64, 122–135, 156–182, 226–258) | `SheetVerdict` code union adds `index_colours_not_allowed`; `uploadErrorMessage` case for it (with `cellList`) and pet-specific `missing_frame` text; fix comments "never a pet" / "a pet is builtin and never has the button"; `draftPreview` unchanged in shape (slot pet flows through). | Browser pre-check and messages | No |
| `src/ui/characters/useWornPreview.ts` (l. 12–81) | For `draft.item.slot === "pet"`: build `petSheetGrid(merged.manifest, itemKeyPrefix({ id: uploadedItemKey(DRAFT_SHEET_ID, 0), slot: "pet" }))` instead of `wornGrid(… lookWithItem …)`; no sample character needed (the `unavailable` state for a missing sample does not apply to pets). Expose `pet: PetSheetGrid \| null` on `WornPreview`. | Preview before save for pets | No |
| `src/ui/portal/pixel-look-preview.ts` (after l. 231) | Pure `petSheetGrid(manifest, prefix)`: rows `s`, `e`, `n`; columns walk 0–3, sit, sleep (sleep only in row `s`, null elsewhere); each cell a `Boxed` of the 16 × 16 frame with one shared size; null when no frame exists. Exports `PET_GRID_DIRS`, `PET_GRID_POSES`. | Dialog pet preview; pure and unit-tested | No |
| `src/ui/characters/WornGrid.tsx` | When `pet` is given, render the pet table (rows Facing down/right/up, columns Walk 1–4, Sit, Sleep) at 1× and 2× with `PreviewCanvas`; otherwise unchanged. | Dialog pet preview | No |
| `src/ui/characters/ItemUploadDialog.tsx` (l. 87–89, 148–156) | Pet: `templateHintPet` text, heading `worn.pet.heading`, pass `worn.pet` to `WornGrid`; `keepsNote` pet variant (no hair mode / recolourable). | Dialog copy and preview for pets | No |
| `src/ui/copy/characters.ts` (l. 61–146) | `slotOne.pet: "pet"`; `templateHintPet(w,h)` (all 16 cells required, no `w` column, feet at the bottom centre); `keepsNotePet`; `worn.pet` block (heading "Your pet", poses Walk 1–4, Sit, Sleep, dirs, caption); `errors.missingFramePet(list)`; `errors.indexNotAllowed(list)` (D36). | UI copy lives in `src/ui/copy/` | No |
| `src/test/wardrobe-sheet-fixtures.ts` (l. 122–152) | `fill` paints the whole cell (`rect[2]`, not 32) so pet cells work; doc unchanged otherwise. | Pet fixtures for unit, route and DB tests | No |
| `docs/spec-v1.md` (l. 2583, 2591–2593) | Phase 1 line: "refuses slot `pet`" → "until phase 2 (GAME-043)"; phase 2 line: template geometry (16 px cells, 4 × 4, 128 × 128, all cells required) and the 422 `index_colours_not_allowed` code. | Spec is the source of truth; it would otherwise contradict the code | No |
| Tests listed under *Tests to write* (existing files edited: `src/lib/validate/wardrobe-sheet.test.ts`, `src/lib/validate/wardrobe-upload.test.ts`, `src/lib/sprites/wardrobe-template.test.ts`, `scripts/sprites/template.test.ts`, `scripts/sprites/wardrobe-templates.test.ts`, `src/lib/sprites/wardrobe-sheet-frames.test.ts`, `src/lib/sprites/worn-sheets.test.ts`, `src/ui/roomlayout/worn-sheets.test.ts`, `src/lib/character-look/resolve.test.ts`, `src/server/wardrobe/sheet.test.ts`, `src/server/wardrobe/sheet.db.test.ts`, `src/app/api/wardrobe-items/wardrobe-sheet-routes.test.ts`, `src/ui/characters/wardrobe-upload.test.ts`, `src/ui/characters/characters-state.test.ts`, `src/ui/characters/item-sheet-state.test.ts`, `src/ui/characters/CharactersView.test.tsx`, `src/ui/characters/ItemUploadDialog.test.tsx`, `src/ui/portal/pixel-look-preview.test.ts`, `src/ui/portal/pixel-look-state.test.ts`) | New and flipped cases | R5 | No |

Files expected to need no change, listed so the implementer does not search again: `src/app/api/wardrobe-items/route.ts`
and `[id]/sheet/route.ts` (slot-agnostic; header pre-check via `isWardrobeTemplateSize`), `src/server/wardrobe/edit.ts`
(price/hide slot-agnostic), `src/server/layout/layout.ts:247` (calls `petOfStored`), `src/server/character-options/look-options.ts:61`
(already selects `image_version`), `src/lib/sprites/map-view.ts:138` (`isPetDrawKey` already accepts `pet.u-…`),
`src/ui/portal/pixel-look-api.ts:83` (the guard now also requires `items.pet`, which the server always sends via
`listWardrobeItems`; fixtures in `src/ui/portal/test-look.ts` already have `pet: []`), `src/ui/characters/ItemList.tsx`
(Upload and Replace buttons appear for pets once widened), `src/ui/characters/useItemUpload.ts`,
`src/ui/checkin/CheckinPage.tsx` (see Decisions D6).

No High path is touched (no `db/migrations/**`, `*.sql`, `src/server/http/**`, `auth*`, config, `.env.example`, Docker
or workflow file). The security review still runs: Areas include `security` and `src/server/wardrobe/sheet.ts` changes.

## Data model / migration
None. Read the constraints: `wardrobe_items_slot_check` allows `pet` (`20261216120000_wardrobe_pets.sql:11-12`);
`wardrobe_items_source_check` `num_nonnulls(builtin_key, image_drive_file_id) = 1`, `wardrobe_items_slot_hair_mode_check`
`(slot = 'headwear') = (hair_mode is not null)` and `wardrobe_items_recolour_check` `recolourable = false or slot in
('top','outfit')` (`20261204200000_wardrobe_items.sql:35-37`) are all satisfied by an uploaded pet (builtin_key null,
a Drive file id, hair_mode null, recolourable false); `wardrobe_items_builtin_key_check` allows null; the price check
is unchanged. No later migration touches `wardrobe_items`. The DB tests insert and update a pet row through the real
schema, which proves it (CI `pnpm test:db`).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/wardrobe-items` | Query now accepts `slot=pet` with `name`, `licence=confirmed`; `recolourable` absent or `false`; no `hairMode`. Body: raw PNG, 128 × 128, ≤ 64 KB | 201 `WardrobeItemDto` (`slot: "pet"`, `builtinKey: null`, `imageVersion: 1`, `hairMode: null`, `recolourable: false`, `price: null`) | 400 `invalid_request`; 422 `invalid_option` (pet with `recolourable=true` or `hairMode`), `licence_not_confirmed`, `image_not_png`, `image_too_large`, `image_bad_size`, `missing_frame` (+`cells`), `background_not_transparent` (+`cells`), **new** `index_colours_not_allowed` (+`cells`); 409 `option_limit`; 502/503 Drive | Admin (`withAuth {tier:"admin"}`, unchanged) |
| PUT | `/api/wardrobe-items/[id]/sheet` | Unchanged; now succeeds for an uploaded pet | 200 `WardrobeItemDto` (version + 1) | As today, plus `index_colours_not_allowed` (+`cells`) for a pet; builtin pet stays 422 `not_allowed` | Admin (unchanged) |
| GET | `/api/wardrobe-items/[id]/sheet` | Unchanged | PNG with ETag `"<id>-<version>"` | Unchanged | Any org member (unchanged) |
| GET | layout / picker endpoints | Unchanged shape; `SeatView.pet` may now be `pet.u-<uuid>-<ver>` | — | — | — |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/sprites/wardrobe-template.test.ts` › "layout equals templateKind() for pet" (extend `it.each` to pet via `templateKind`) | Lib and script geometry locked |
| `src/lib/sprites/wardrobe-template.test.ts` › "pet: 128 x 128, 16 cells of 16 x 16, all required, order walk s/e/n 0..3 then sit s/e/n, sleep" | Pet layout |
| `src/lib/sprites/wardrobe-template.test.ts` › "template sizes of the five slots are distinct" | Slot-less header check keeps meaning |
| `src/lib/sprites/wardrobe-template.test.ts` › "pet cell suffixes equal itemKeys(pet) suffixes" (uses `itemKeys({id:"x",slot:"pet"})`) | Template matches the GAME-038 frame set |
| `scripts/sprites/template.test.ts` › "pet template: cells inside the image, no overlap, labels within the 32 px pitch, cells transparent, required ring, feet guide at [8,15]" | Script render |
| `scripts/sprites/template.test.ts` › "writeWardrobeTemplates writes png and json for the five wardrobe slots" (flip of l. 145) ; "writes one PNG + JSON per kind" stays without pet | Output set |
| `scripts/sprites/wardrobe-templates.test.ts` (SLOTS + `pet`) › "equal a fresh render", "png size equals the layout size" | Committed `pet.png/json` |
| `src/lib/validate/wardrobe-sheet.test.ts` › "pet: a valid sheet passes" / "wrong_size for a top-sized sheet" / "missing_frame names sleep" / "background_not_transparent names walk.e.1" / "index_colours_not_allowed names the cells with an index-colour pixel" / "an index colour at alpha < 255 or outside every cell is allowed" / "recolourable flag is ignored for pet" | Validator |
| `src/lib/validate/wardrobe-upload.test.ts` › "slot=pet with name and licence is ok" (flip of l. 28–34) ; "pet with recolourable=true or any hairMode is 422 invalid_option" ; "isWardrobeTemplateSize(128,128) is true" | Create query |
| `src/server/wardrobe/sheet.test.ts` › "checkSheetBytes pet: ok; image_bad_size for a top-sized PNG; index_colours_not_allowed with cells" | Server check |
| `src/server/wardrobe/sheet.test.ts` › "replace checks a pet against the pet template" | Replace uses stored slot |
| `src/app/api/wardrobe-items/wardrobe-sheet-routes.test.ts` › table rows for pet (flip l. 105 to a success case; add wrong size, missing frame, index colours with `cells` in the body, `recolourable=true`, `hairMode=full`) ; "slot=pet with a valid pet sheet reaches createWardrobeItem with slot pet" | Route, R7 order (refusals before `getPool`) |
| `src/server/wardrobe/sheet.db.test.ts` › "create pet: version 1, builtin_key null, hair_mode null, not recolourable, sort after the starter pets" | AC1, no migration needed |
| `src/server/wardrobe/sheet.db.test.ts` › "create pet writes one wardrobe_item.create audit row with slot pet and licenceConfirmed" | AC2 audit |
| `src/server/wardrobe/sheet.db.test.ts` › "the pet cap counts the starter pets" (fill to `perSlot` incl. 4 seeded → 409 `option_limit`) | Cap |
| `src/server/wardrobe/sheet.db.test.ts` › "replace pet bumps the version, deletes the old file and audits wardrobe_item.sheet_replace with slot pet" | AC1 replace, AC2 |
| `src/server/wardrobe/sheet.db.test.ts` › "replace of another org's uploaded pet is 404 with no Drive call; replace of a builtin pet stays 422 not_allowed" | R6, kept refusal |
| `src/server/wardrobe/sheet.db.test.ts` › "an uploaded pet is priced, hidden and shown through updateWardrobeItem, listed in slot pet, and a member unlocks it (points on)" | AC3 |
| `src/lib/character-look/resolve.test.ts` › "petOfStored gives pet.u-<id>-<ver> for an uploaded pet (also hidden); null when both builtinKey and imageVersion are null" ; "isPetDrawKey accepts pet.u-<uuid>-<ver>" | Draw key contract |
| `src/lib/sprites/worn-sheets.test.ts` › "uploadedRefsOf adds uploaded pet keys with slot pet; builtin and malformed pet keys add none; dedupes with looks" | Pet refs |
| `src/lib/sprites/wardrobe-sheet-frames.test.ts` › "pet: 16 x 16 frames keyed <prefix>.<suffix> with anchor [8,16]; absent cells omitted" ; "PET_SHEET_ANCHOR equals the anchor of every builtin pet.* frame in public/sprites/office.json" | Ground point parity |
| `src/ui/roomlayout/worn-sheets.test.ts` › "wornLayers merges a ready pet sheet as pet.u-<id>-<ver>.* frames mapped to its image" | Map atlas |
| `src/ui/roomlayout/wardrobe-sheets.test.ts` › "a pet entry is checked against the pet template size" | Store |
| `src/ui/portal/pixel-look-state.test.ts` › "pickerSheetRefs includes an offered uploaded pet; pickerPet gives its uploaded key" ; "offered lists a visible uploaded pet with its price and lock; a hidden one only when owned or worn" | Picker, AC3 |
| `src/ui/portal/pixel-look-preview.test.ts` › "petSheetGrid: 3 rows x 6 columns, sleep only in row s, one shared size; null without frames" | Dialog grid |
| `src/ui/characters/characters-state.test.ts` › "canPreviewItem true for an uploaded pet (imageVersion set); sampleLook gives pet.u-<id>-<gen>" (update l. 358–361) | Characters preview |
| `src/ui/characters/item-sheet-state.test.ts` › "sheetTarget for an uploaded pet gives slot pet" | Sheet fetch |
| `src/ui/characters/wardrobe-upload.test.ts` › "sheetVerdict pet: index_colours_not_allowed with cells" ; "uploadErrorMessage index_colours_not_allowed and pet missing_frame" ; "draftPreview for a pet gives the draft pet prefix and its present cells" ; "createQuery for pet has slot, name, licence only" | Browser pre-check |
| `src/ui/characters/ItemUploadDialog.test.tsx` › "pet: template link /wardrobe-templates/pet.png, pet hint, no recolourable or hair mode controls" ; "pet: shows the pet frame grid, not the sample character grid" | Dialog |
| `src/ui/characters/CharactersView.test.tsx` › "Pet group … and an Upload button" (flip l. 355) ; "an uploaded pet row has Replace sheet" | Item list |

## Approach
1. **Template geometry first (pure).** Rewrite `wardrobe-template.ts` with per-slot geometry; mirror it in
   `template.mjs` as a separate pet kind (`templateKind`), keeping the nine VIS-03 kinds and their tests unchanged.
   Run `pnpm sprites:template:wardrobe`, `pnpm format`, commit `public/wardrobe-templates/pet.{png,json}` and check the
   other four files are unchanged (`git status`).
2. **Widen the slot.** `UploadSlot = WardrobeSlot`, `UPLOAD_SLOTS` + `pet`. Run `pnpm typecheck`; fix every
   `Record<UploadSlot, …>` (`copy/characters.ts` `slotOne`) and any exhaustive switch the compiler lists.
3. **Validator and code.** Pet-only index-colour refusal (`index_colours_not_allowed`, with `cells`), after
   `missing_frame` and `background_not_transparent`, same order in browser and server (one validator). Add the code to
   `ApiErrorCode` and `copy/api.ts`.
4. **Server.** Remove the dead `isUploadSlot` branch in `replaceWardrobeSheet`, keep the builtin refusal. R6: every query
   is already `orgQuery` with `scope`; R7: all body-dependent refusals happen in the route before `getPool`, and the
   service refuses before Drive; no 401/403 after a side effect (unchanged). Audit actions reused with `slot: "pet"`.
   R2: no migration (constraints read above).
5. **Draw key and sheet pipeline.** `petOfStored` fallback; `uploadedRefsOf(looks, pets)`; `sheetFrames` pet branch
   with `PET_SHEET_ANCHOR`; the single `RoomMap.tsx` call-site change; `pickerSheetRefs` pets. A pet whose sheet is
   loading or failed has no frames, so the painter draws nothing (GAME-040's "frames missing → draw nothing").
6. **Admin UI.** `canPreviewItem` / `sampleLook`; dialog: pet hint and copy, pet frame grid via `petSheetGrid` in
   `useWornPreview` / `WornGrid`. Copy only in `src/ui/copy/*` (D36).
7. **Spec.** Update VIS-08 lines 2583 and 2591–2593.
8. **Checks.** `pnpm format:check`, `pnpm typecheck && pnpm check:layers` (R1: lib changes stay pure; UI imports only
   lib/ui; no new server imports outside `src/app/api/**`), `pnpm test`, `pnpm build`; `pnpm test:db` locally if a DB is
   available, else CI.

Rules: R1 (layers unchanged), R2 (no schema change), R3 (no config), R4 (nothing outside this list without a note in
`impl-log.md`), R5 (tests above), R6 (org-scoped queries, verified by DB tests), R7 (refusal order unchanged and
tested). Domain focus: Vietnamese diacritics in item names already covered by `text()` (NFC) — add one pet name with
diacritics to the create DB test ("Mèo cam"); empty/null: `petOfStored` with both keys null.

Size: about 300 changed product lines and about 300 test lines, plus the generated `pet.json` and `pet.png`. That is
above the ~400-line guide, but most of it is tests and generated output, and a split would leave AC1 undeliverable in
either half, so no split is proposed (fallback in *Split proposal*).

## Decisions for Ming
Each has a default; the plan is built on the default.
- **D1 Pet template layout.** Default: 16 px cells, 4 × 4 grid (rows walk `s`, `e`, `n` frames 1–4; last row sit `s`,
  `e`, `n` and sleep), 32 px spacing so the labels fit, sheet 128 × 128 px, feet guide at the bottom centre (same ground
  point as the starter pets), all 16 cells required, no `w` column (mirrored from `e`). Alternative: 32 px cells with the
  pet in the lower half (same tooling as clothes, more empty pixels).
- **D2 Error for index colours in a pet sheet.** Default: a new 422 code `index_colours_not_allowed` that names the
  cells. Alternative: reuse `no_index_colours` (today it means the opposite: "a recolourable item lacks index colours").
- **D3 Starter pets cannot be replaced.** Default: keep refusing a sheet replace on the 4 starter pets (422
  `not_allowed`); only uploaded pets get Replace sheet. Alternative: let an Admin replace starter pet art (needs a
  storage change, not planned).
- **D4 Preview before save for a pet.** Default: a grid of the pet's own frames (facing down/right/up × walk 1–4 and
  sit, plus sleep) at 1× and 2×, instead of the sample character grid. Alternative: the sample character with the pet
  beside it, or both.
- **D5 Pet cap.** Default: uploaded pets share the existing 100-items-per-slot limit with the 4 starter pets (96
  uploads; hidden count). Alternative: a separate, smaller pet limit.
- **D6 Where uploaded pets show.** Default: the same places as starter pets (OQ-255): room maps and the check-in map
  (once GAME-040 is merged), the picker and the Characters page; not chat, Who's here or the welcome card. So only
  `RoomMap.tsx` passes pet refs; `CheckinPage.tsx:651-658` is left unchanged because that atlas feeds chat, Who's here
  and the welcome card only (the check-in map loads its sheets inside `RoomMap`).

## Specialist input used
- api-platform-engineer: adopted 1 (widen `UploadSlot`/`UPLOAD_SLOTS`), 2 (pet takes no recolourable/hairMode; flip the
  route test), 3 (keep the builtin refusal, drop the dead branch), 4 (distinct sizes test), 5 (pet index-colour
  refusal), 6 (`petOfStored` fallback, pet refs, `sheetFrames` pet branch, draw key `pet.u-<uuid>-<ver>`), 7 (reuse
  audit actions), 8/9 (R6/R7 unchanged; wrong-size pet test), 10 (test list), 11 (spec update, no migration README).
  Open question 3 (name only) adopted; 4 (check-in) answered by D6; 5 (cap) → D5; 6 (draft preview via
  `DRAFT_SHEET_ID`) adopted.
- frontend-developer: adopted findings 1–9: 4 × 4 layout and anchor `[8,16]` (verified in `office.json`), template
  copy fixes, `canPreviewItem`/`sampleLook`/`sheetTarget`, `pickerSheetRefs`, the distinct-code recommendation,
  pet copy block, fixtures. Adjusted: the pet column pitch is 32 px (not 24) because labels such as `walk.s.0` are
  31 px wide (`font.mjs` `ADVANCE = 4`), so the sheet is 128 × 128 rather than 96 wide. Adjusted: the pet kind lives
  outside `templateKinds()` so the VIS-03 uniform-pitch tests stay valid. Rejected: a separate `SheetSlot` type (the
  ticket says widen `UploadSlot`); larger preview scales (VIS-07 says 1× and 2×); the beside-sample view in the
  dialog (D4 default is the frame grid; the saved-item Preview on the Characters page already shows the pet beside the
  sample).

## Assumptions
- **Builds on GAME-040's plan** (batch `2026-12-16-7`, branch `claude/keen-ride-a9979z`, not merged). As summarised by
  the orchestrator (this planner had no shell to run `git show` on that branch): GAME-040 draws the pet from
  `SeatView.pet` (the draw key string) through `petOps(manifest, …)` in a new `src/lib/sprites/pet.ts`, with frame
  keys `<drawKey>.sit.<d>`, `<drawKey>.sleep`, `<drawKey>.walk.<d>.<n>` and `pet.shadow`, `w` drawn as flipped `e`, and
  draws nothing when a frame is missing. GAME-043 relies on that: the uploaded draw key is `pet.u-<uuid>-<ver>` and its
  frames reach the map atlas through `useWornSheets` → `withSheets` (`atlas.sources`), which GAME-040's painter reads
  via `frameSource` like other layers. If GAME-040 keys frames on `builtinKey` or filters `SeatView.pet`, rebase
  must align it with the draw key.
- **Hotspot:** `src/ui/roomlayout/RoomMap.tsx` is also edited by GAME-040. GAME-043 changes only lines 217–220 and is
  built after GAME-040 and rebased on it. GAME-040 may also touch `src/ui/portal/pixel-look-preview.ts` (`petOps`
  moves to `src/lib/sprites/pet.ts`); `petSheetGrid` then imports from wherever `petOps`/frame keys live after the
  rebase. No other open ticket (SIM-223, SIM-223.1) lists these files.
- **Only verifiable once GAME-040 is merged:** the "drawn on maps" half of AC1 (pixels on the check-in and room maps,
  ground point vs. starter pets, `w` facing). Before that, the reviewer verifies the data path only (draw key in
  `SeatView.pet`, pet refs, pet frames in the map atlas).
- The uploaded pet's displayed name is the item name, 1–40 characters (VIS-06 name rules); recolourable false, no hair
  mode.
- A replaced pet sheet shows on open maps at the next layout load (new version in the draw key), as for other items.
- `useItemUpload.ts` and `ItemList.tsx` need no code change once `isUploadSlot` is true for pets; if the compiler
  disagrees, the fix is recorded in `impl-log.md`.
- The `w` row is not shown in the dialog pet grid (no `w` cells; mirroring is a map-draw behaviour owned by GAME-040).

## Blocking questions
None.

## Split proposal
None. Fallback if review finds the diff too large: slice A = template, validator, server and Admin upload dialog
(AC1 upload and preview, AC2, AC3); slice B = draw path (`petOfStored`, pet refs, `sheetFrames` pet branch,
`RoomMap.tsx`, picker refs, Characters page preview) — AC1 "drawn on maps", after GAME-040.
