# Consult — frontend-developer (SIM-111.3, 2026-12-08)

## Findings (SIM-111.3, consult)

Slice 1 is already in the repo (`src/server/seat-sets/art.ts` and `drive-cleanup.ts` exist). I did not check whether `SeatSetDto.art` and `listSeatSets` are fully wired. S3's plan is in `work/tickets/SIM-111/plan.md` "Split proposal" (lines 294-301) and the frontend notes (lines 239-246).

Current code that S3 touches:
- `src/lib/sprites/item-art.ts`
  - `resolveItemArt` tries the item's custom image (guarded by `imageFits`), then `art.sprite`, then the library frame, then the placeholder.
  - `placedArtEntries(layout, items, shapes)` collects the images to preload. For a seat it adds the desk art at `itemArtDir(row, rotation)` and, in `desk_chair` mode, the chair at `OPPOSITE[ROTATION_DIR[rotation]]`.
  - The file has an import rule: it must not import `map-items/art`, `library` or `./placement`. A new set-image-id helper has to stay import-free.
- `src/lib/sprites/placement.ts`
  - Seats call `addRowItem` for the desk at ~L525 and for the chair at ~L556, with `parts.spot.dir` as the chair direction.
  - The chair direction `parts.spot.dir` is not the same as the `OPPOSITE[...]` direction `placedArtEntries` uses for the chair. Check that both give the same direction, or the preloaded chair set image will not be the one that gets drawn.
  - `addRowItem` passes `libraryKey` and handles `frame` and `image` results. A set image result is `type: "image"`, so the existing `custom` branch (L350-368) already draws it, bottom-left aligned.
  - `art.shapes[seat.id]` is how placement learns the seat's set. `SeatShapeRef.setId` identifies the set, and Standard has `setId: null`.
- `src/server/layout/layout.ts` (L111-116) builds `seatShapes` from the seat query. There is no set-art read yet.
- `src/lib/sprites/map-view.ts` (L145-157) parses `seatShapes` defensively, using `isObject` and `isStr` guards. A parsed `seatSetArt` map must follow the same pattern.
- `src/ui/roomlayout/catalog-images.ts` keys its decoded cache by image id.
  - `itemSize(key, dir, version)` is hard-wired to `itemImageId`.
  - `useCatalogImages.ts` branches `parseItemImageId(id)` to `itemsApi.getArtImage`, else `api.getImage` (device types). A `set:<id>|<role>|<dir>` id must be branched before the device-type fallback, or it would call the device-type image API.
- `src/ui/roomlayout/LayoutEditor.tsx` (L108-126) builds `entries` from `placedArtEntries(draftToRoomLayout, artItems, draftShapes)`.
  - It builds swatch entries separately, and they cover floors only.
  - `CheckinPage.tsx:134` and `RoomMap` are the other `placedArtEntries` callers.

## Recommendations
1. **Payload (AC1, R6).** Add `LayoutResponse.seatSetArt: Record<setId, SeatSetArtDto>` as a separate map, one plain unlocked select on `seat_set_art` scoped by `org_id = $1`, restricted to the set ids that appear in `seatShapes`.
   - Do not add art fields to `SeatShapeRef`. It flows through the editor draft, `save-plan` and `seat-sets.ts`, so adding fields there would widen the diff and could leak into saves. The plan already adopts this.
   - Make the field optional in the type and the parser, so an older server's response still parses.
   - Add the same parse test pattern as `seatShapes`: ignore non-objects and unknown roles, directions and versions.
2. **Set image ids.** Add `setImageId(setId, role, dir)` and `parseSetImageId` in `item-art.ts`, import-free. Add `SetArtEntry` (or generalise `ItemArtEntry` with an `id`). Extend `catalog-images.ts` with a `setSize` next to `itemSize`. Branch `useCatalogImages` on `set:` before `api.getImage`, using the S2 `seat-sets-api` `getArtImage`.
3. **Resolve order (AC1, AC2).** Give `resolveItemArt` an optional `setArt?: {id, version, role-size check}` input. Try it first, guarded by `imageFits(item, box, size)` against the same box the item art uses. A missing, undecoded or wrong-size image falls through to the item chain unchanged.
   - Placement: pass set art for the desk or anchor (role `desk`) and for the chair (role `chair`).
   - Role mapping: a chair-only seat's anchor is a chair, so use the role of the set's mode (`seatSetArtRole`, `setArtRoleUsed` from `src/lib/seat-sets/art.ts`), not the sprite kind.
4. **Preload.** In `placedArtEntries`, add set entries for the same `{role, dir}` placement will draw. Dedupe by id. Extract one shared direction function so preload and draw cannot drift.
5. **Editor.** `LayoutEditor` reads set art from `SeatSetDto.art` in the seat-sets list (S1 optional field), not from the layout response. Merge it into the `entries` memo and into the `entriesKey` dependency. Palette swatch (Q3, default yes): `ItemSwatch` shows set art for `desk` or `chair` tools that carry `set.setId`, in `palette.ts`. Keep the swatch size rule the same (`imageFits` with fixed box 2x1 desk, 1x1 chair).
6. **Standard room unchanged (AC3).** Without `seatSetArt`, or with a set that has no art rows, there are no set candidates, so the draw list must be identical. Add a regression test that compares the whole draw list with and without an empty `seatSetArt`. Also assert the Standard seat (`setId: null`) never looks anything up.
7. **Tests.**
   - `item-art.test.ts`: set-first order, a wrong-size set image falling through to the item's image, and a missing set image falling through to the item's image.
   - `placement.test.ts`: desk and chair draw their set images, and a chair-only set draws only the chair role.
   - `placedArtEntries`: set entries, dedupe, and the direction match.
   - `map-view.test.ts`: parser.
   - `layout.test.ts` (or db test): the select is scoped by org.
   - `catalog-images.test.ts`: `setSize` and id parsing.
8. **Layers (R1).** Id helpers and parsing belong in `lib`. `catalog-images` and `useCatalogImages` stay in `ui`. Only the `api` route handlers may reach `src/server/layout/layout.ts`. Run `pnpm check:layers`.

## Risks
- Direction mismatch between `placedArtEntries` (OPPOSITE of rotation) and placement (`parts.spot.dir`) for the chair, which would preload the wrong image and leave the set chair art never drawn.
- A set image that is decoded late makes the draw jump from item art to set art. `version` already triggers a redraw, so this is the same as items today. Make sure `sync` also drops set entries that are no longer placed.
- Lock order: S1 says the art writer takes the set `for share`. The layout read is an unlocked select inside the caller's snapshot or lock, as the other reads there are. Do not add a lock.
- R7: no new 401/403 paths. The layout route already goes through the auth wrapper.
- Set art changes when a seat's set changes in the editor draft. The editor must look up art by the draft seat's `set.setId`, not the saved one, or the preview is stale until save.
- The ticket size is M. The ~500 lines in the split plan is plausible. If the diff grows, split the palette swatch as a follow-up (R4).

## Open questions
1. Is the Q3 default (palette swatch shows set art) confirmed? Q7-Q12 are in `work/tickets/SIM-111/ticket.md`. I did not read them, so the planner should check for conflicts with the points above.
2. Does the layout read need art for hidden sets? Seats can reference a hidden set, so `seatShapes` includes it. Recommendation: include any set referenced by `seatShapes`.
3. SIM-110 is a dependency. Confirm it is merged, and whether it changed `placement.ts` or `LayoutEditor.tsx`.
