# Consult — frontend-developer (SIM-111)

## Findings

SIM-111 consult, read-only. I did not read the API routes, server code or migrations. The scope here is the Map items UI, the client image cache and the draw fallback.

### Map items UI (SIM-107)
- **Dialog:** `SeatSetDialog` (`src/ui/mapItems/SeatSetDialog.tsx:178-231`) is a plain form built on `EntityFormDialog`, with name, mode radios and desk/chair selects. Its only calls are `api.create` and `api.patch`.
- **Set DTO:** `SeatSetDto` (`src/lib/seat-sets/types.ts:7-15`) has no art fields (no hasImage or imageVersion per role/direction). The list, dialog and row summary cannot show or cache anything per set until the DTO grows them.
- **Set API client:** `createSeatSetsApi` (`src/ui/mapItems/seat-sets-api.ts:13-37`) only has `list`, `create` and `patch`. It reuses `apiCall` from `map-items-api`.
- **Sets section:** the `Row` and `SeatSetsSection` (`SeatSetsSection.tsx:35-112`, `:194-272`) have no thumbnail or art entry point. `Edit` is disabled until the item catalog is ready (`:75`). Nothing there depends on set art, so it is easy to add an "Art" button.
- **Per-direction pattern to copy:** `MapItemEditorAppearance.tsx` has the direction radiogroup (`:152-161`, local `Radios` at `:43-95`), the 2x and 1x preview with `imageRendering: pixelated` (`:110-135`), the PNG file input (`:236-247`) and the size hint from `expectedImageSize` (`:104`, `:225`).
- **Upload checks:** `checkMapItemImage` (`map-item-image.ts:23-43`) checks the byte size first, then reads the bytes, then `parsePng`, then `mapItemImageFits`. It is the client mirror of "checked before any DB or Drive call". `artErrorMessage` and `artOutcome` (`:46-84`) map error codes to copy and fall back to `mapItemErrorMessage`.
- **Per-direction sizes:** `expectedImageSize` (`map-item-art.ts:37-45`) takes `{kind, w, h}` and a direction, and it already handles rotation through `sizeFor`.
  - The desk is a set-role item, so its size comes from the desk's `MapItemDto`.
  - The chair is 1x1 (`placement.ts:387`).
  - A chair-only seat anchors on the chair row with `itemBox(row, rotation)` (`placement.ts:361`). Use the chair row's own w/h for that mode, not a hard-coded 1x1.
- **Item list needed:** `artDirs(item)` (`map-item-art.ts:11-13`) gives the allowed directions. Directional items use `allowedDirs`, and non-directional ones use only `s`. The set UI needs the item rows (the dialog already receives `items`) to decide which directions apply to the desk and chair.
- **Preview endpoint:** SIM-108's palette preview per set lives in `src/lib/layout-editor/palette.ts` and `ItemSwatch.tsx` (`:47` fetches `itemImageId(key, "s")`). It will need set art too (see Open questions).

### Client image fetch and cache (SIM-036.5 / LAY-07)
- **Cache core:** `createImageUrlCache` (`src/ui/deviceTypes/image-url-cache.ts:18-85`) is keyed by an opaque `id` plus `imageVersion`.
  - It does one fetch per `{id, version}`.
  - It revokes old blob URLs.
  - It limits concurrency to 4.
  - It keeps only entries that are listed in the next `sync` call and have `hasImage`.
  - A new id scheme needs no cache change. It needs only a new id prefix and a new `load` branch.
- **Editor hook:** `useMapItemImages` (`useMapItemImages.ts:12-48`) builds the cache, resolves each id through `parseItemImageId` and `api.getArtImage`, and returns `(item, dir) => url`. The Seat Sets UI needs an analogous hook, or one generalised so a single cache handles both `item:` and `set:` ids.
- **Map hook:** `useCatalogImages` (`src/ui/roomlayout/useCatalogImages.ts:18-63`) loads through `parseItemImageId(id)`, otherwise falls back to the device-type API (`:33-36`). A new set id would otherwise fall into `api.getImage(id)`, so `load` must branch on the new prefix first.
- **Decoded size:** `createCatalogImages` (`catalog-images.ts:25-98`) also decodes the images. `itemSize(key, dir, version)` (`:60-71`) is hard-wired to `itemImageId`. The resolver needs the same for set art.
- **Id helpers:** `itemImageId` and `parseItemImageId` (`src/lib/sprites/item-art.ts:30-39`) use the format `item:${key}|${dir}`. Item keys contain `.` and not `|`, so the format is unambiguous. A set id needs something like `set:${setId}|${role}|${dir}`, with `setId` a uuid, and a matching parser that returns null for other prefixes. Both parsers must keep returning null for the other family. `useCatalogImages` currently treats any non-`item:` id as a device type uuid.
- **Cache gating:** `sync` drops any entry whose `hasImage` is false (`image-url-cache.ts:63-66`). A set with no uploaded art costs no requests.

### Draw fallback (`src/lib/sprites/item-art.ts` and `placement.ts`)
- **Item chain today:** `resolveItemArt` (`item-art.ts:67-96`) goes custom image, then chosen sprite, then library frame, then placeholder. It reads `p.item.art[p.dir]` and fetches the size via `p.image(builtinKey, dir, version)`. The image must pass `imageFits` (`:52-64`) or it is skipped. A failed or wrong-size set image therefore falls through to the next level.
- **Set art does not exist in the draw path.** `placement.ts` calls `addRowItem` for the desk (`:363-371`) and the chair (`:380-388`), and `addRowItem` calls `resolveItemArt` (`:245-253`). Neither call knows about a set.
- **Shape carries the set id:** `art.shapes?.[seat.id]` is a `SeatShapeRef` (`shape.ts:10`) with `setId`, and the server fills it (`src/server/layout/layout.ts:109-114`, parsed in `src/lib/sprites/map-view.ts:143-148`). The set id is already available at draw time. What is missing is set art flags (hasImage and imageVersion per role and direction), which would have to travel with the shape. That means changing `SeatShapeRef` or adding a parallel map in `layout.ts:72`, `layout.ts` (server), `map-view.ts` and `validate/layout.ts`. The shape is also stored in the layout editor draft (`draft.ts:110-127`), which has the same risk.
- **Chair direction:** `placedArtEntries` computes the chair direction as `OPPOSITE[ROTATION_DIR[rotation]]` (`item-art.ts:122`). The draw path uses `parts.spot.dir` (`placement.ts:384`). These must agree. A test already guards `ROTATION_DIR` against `ROTATION_TO_DIR` (`item-art.ts:9`). The same guard is needed for the set chair direction.
- **Anchor direction for the desk:** `itemArtDir(row, rotation)` (`item-art.ts:44`) gives `s` for non-directional items and floors. Set desk art follows the same rule (a non-directional desk has only `s`).
- **Preloading:** `placedArtEntries` (`item-art.ts:99-125`) lists only item images. It is used by `CheckinPage.tsx:125` and `LayoutEditor.tsx:109,115`. Set art entries must be added there, including the chair-only case where the anchor is the chair.
- **Import rule:** `item-art.ts:6-7` forbids importing `@/lib/map-items/art`, `library` or `./placement`, to avoid an import cycle. Put any new set-art id/parse helpers in `item-art.ts` itself or a small new `lib/sprites` file with no such imports.

## Recommendations

1. **Data shape (AC 1, 2, 3).**
   - Add a per-set art summary to `SeatSetDto`: for each role (desk, chair) and direction, `{hasImage, imageVersion}`. Mirror the `art[dir]` shape of `MapItemDto`.
   - Return it from the list and patch responses.
   - Carry the same summary in `SeatShapeRef`, or in a parallel `seatArt` map on the layout payload and `map-view`, so the map can draw it without extra calls.
2. **Draw fallback (AC 3).** Extend `resolveItemArt` with an optional `setArt: {hasImage; imageVersion; id}` argument checked first, using the same `image()` size lookup and `imageFits`. If a set image is missing, still loading or the wrong size, fall through to `item.art[dir]` and then the existing chain. Pass it from `placement.ts:363` (desk or chair anchor) and `:380` (chair). Add unit tests: set art wins, set art too small falls to item art, no set art equals today's output, Standard (`setId` null) is unchanged, chair-only anchor.
3. **Ids and cache (AC 2).**
   - Add `setImageId` and `parseSetImageId` beside `itemImageId`.
   - Branch `load` in `useCatalogImages.ts:33` and `useMapItemImages.ts:23` on the new prefix before the device-type fallback.
   - Make `catalog-images.ts` expose `setSize(...)`, or generalise `itemSize` to take an id.
   - Extend `placedArtEntries` so a set's images are fetched only for placed seats.
4. **API client.**
   - Add `getArtImage(setId, role, dir)`, `putImage`, `deleteImage` to `seat-sets-api.ts`, mirroring `map-items-api.ts:78-112`.
   - Reuse `apiCall`, the PNG blob type check at `:84`, and the `image/png` content type on PUT.
5. **UI.**
   - Add an "Art" button per row in `SeatSetsSection`, next to Edit, that opens an art dialog. Reuse the direction radiogroup and the preview figure, and extract the `Radios` helper (currently local at `MapItemEditorAppearance.tsx:43`) rather than copying it.
   - The dialog needs Desk and Chair sections (only the roles the set's mode uses, via `usesDesk` and `usesChair`) and per-direction choose, remove and preview, with the required size hint from `expectedImageSize` using the underlying item's w, h and kind.
   - Reuse `checkMapItemImage` as is. It takes `{kind, w, h, directional}` and a direction. For the chair, pass the chair item's own row.
   - Keep the copy in `src/ui/copy/mapItems.ts`, reusing the `art.errors` texts.
   - Only Admins reach this page, and the server returns 403 from the auth wrapper.
6. **Editor palette.** Update the SIM-108 per-set swatch to show the set's art, or document why it does not. It should use the same fallback chain.
7. **Tests.**
   - Cover the dialog and view markup in the style of `SeatSetDialog.test.tsx` and `MapItemEditorAppearance.test.tsx`.
   - Cover the id parser and the hook branching.
   - Check that Standard and set-less rooms produce identical placement output.

## Risks

- **Payload plumbing:** adding set art to `SeatShapeRef` touches many files (see the `seatShapes` grep: 34 files, among them `draft.ts`, `save-plan.ts`, `validate/layout.ts`, `server/layout/save.ts`). The shape that is saved and compared in the layout editor must not start including art flags, or every edit would look like a change. Prefer a separate art map keyed by set id.
- **Stale caches:** after an upload or remove, the cache key `{id, imageVersion}` must change. The server must bump the version on every change, as it does for map item images, and the set list must be reloaded (`sets.reload()`). Otherwise the map keeps the old blob.
- **Cache cap:** the cache loads at most 4 files at once. The set editor and the map may each hold their own cache, which doubles requests to the same URLs. Share one cache per page where possible.
- **Id collision:** the device-type fallback in `useCatalogImages.ts:34` would treat an unrecognised prefix as a device type uuid and request the wrong endpoint.
- **Direction mismatch:** the chair direction is computed in two places (`item-art.ts:122` and `placement.ts:384`). A mismatch makes the map ask for art that was never preloaded.
- **Wrong item sizes:** if the desk or chair item on a set is later changed (the dialog has a `changeHint`, `SeatSetDialog.tsx:172`), previously uploaded images may no longer fit. The draw path skips them silently through `imageFits`, but the UI should say so, or the PATCH should clear or keep them (see Open questions).
- **High path:** `db/migrations/**` is a High path, so Ming must approve the plan. The migration must be expand-only (R2).
- **R7:** auth errors (401/403) must come only from the auth wrapper, before any side effect. The size, format and 64 KB checks must run before any DB or Drive call.

## Open questions

1. What happens to a set's uploaded art when the set's desk or chair key changes (`seat-sets-state.ts` `submitPlan` and the dialog's `changeHint`)? Keep, delete or flag it. D107 is the place to check.
2. Should the Appearance preview in the editor (SIM-108) show set art? Spec LAY-07 phase 2 should say.
3. How does set art behave for a set in `desk` mode when the desk is non-directional? Presumably only `s`. Confirm.
4. Should `desk_chair` and `chair` mode sets share one chair art slot per direction? The model should name two roles with up to four directions each, giving at most 8 images per set. Confirm the limit and whether one image per set role replaces the existing ones.
5. Is the default set (`isDefault`) allowed set art? Standard rooms must remain unchanged (Test plan), so the default set with no art must draw exactly as today.
6. Does set art also apply to places other than the map (check-in view, `CheckinPage.tsx:125`, and the editor canvas)? Both already use `placedArtEntries`, so I assumed yes.
