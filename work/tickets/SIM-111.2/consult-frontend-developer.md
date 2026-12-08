# Consult — frontend-developer (SIM-111.2, 2026-12-08)

# SIM-111.2 consult: Seat set Art dialog (frontend)

## Findings

**Already in place from SIM-111 slice 1**
- `src/lib/seat-sets/art.ts` has `SET_ART_ITEM`, `seatSetImageFits(role, dir, px)`, `setArtRoleUsed(mode, role)`, `setArtDirAllowed(itemKey, dir)` and `emptySetArt()`.
- `SeatSetDto.art` is `Record<role, Record<Direction, {hasImage, imageVersion}>>`. It is optional, because a previous-image server may omit it. The UI must treat a missing `art` as `emptySetArt()`.
- The server route is `/api/seat-sets/[id]/art/[role]/[dir]/image`. PUT and DELETE need Admin, GET needs user. PUT returns the full set DTO, and DELETE returns 204.

**Existing UI to mirror**
- `src/ui/mapItems/seat-sets-api.ts` has only `list`, `create` and `patch`. It reuses `apiCall` from `map-items-api.ts`. The new `getArtImage`, `putImage` and `deleteImage` should copy `map-items-api.ts:89-123`: a GET that checks `blob.type` starts with `image/png`, a PUT with `content-type: image/png` and `json` as the reader, and a DELETE with `call<null>`.
- `src/ui/deviceTypes/image-url-cache.ts` (`createImageUrlCache`) is generic and keyed by `{id, hasImage, imageVersion}`. A version bump drops and reloads the entry, which covers the "preview refreshes" criterion. Only the id scheme and the `load` function need to be new.
- `useMapItemImages.ts` is the template for a seat-set hook: it makes a cache per api in an effect, calls `sync(entries)` in another effect, and returns a getter. It parses ids with `parseItemImageId`, which returns null for unknown ids.
- `src/lib/sprites/item-art.ts:30-42` has `itemImageId` and `parseItemImageId` (`item:<key>|<dir>`). Add `setImageId(setId, role, dir)` and `parseSetImageId` there, producing `set:<id>|<role>|<dir>`. Both are pure and import-free. The two prefixes cannot collide, and `parseItemImageId` must still return null for `set:` ids. S3 will reuse these helpers.
- `map-item-image.ts` has `checkMapItemImage`, `artErrorMessage` and `artOutcome`, but all three take an `ArtItem` of `{kind, w, h, directional}`. `SET_ART_ITEM` supplies `{kind, w, h}`, so adding `directional` makes it fit. Check what `directional` is per `libraryItem(deskKey)`: the desk is directional, and the chair probably is too. `expectedImageSize` in `map-item-art.ts` takes the same item shape. The clean route is to pass `{...SET_ART_ITEM[role], directional: true}` to the existing helpers. This reuses the existing error copy, as the ticket asks for ("Errors use the existing art error copy"). Slice 1 notes say to use `seatSetImageFits`. `checkMapItemImage` calls `mapItemImageFits(item, dir, item.w, item.h, px)`, which is the same rule `seatSetImageFits` wraps. So either reuse it with the shaped item, or add a small `checkSeatSetImage(file, role, dir)` that calls `seatSetImageFits` directly. The second option is safer against drift.
- `Radios` is a private function in `MapItemEditorAppearance.tsx:43-95`. The slice 1 plan says to extract it for the dialog's direction picker. Extracting it means moving it to its own file, such as `Radios.tsx`, without changing behavior.
- `SeatSetsSection.tsx` holds a `Dialog` union state (`none`, `create`, `edit`). The sets list comes from `useList(api.list)`, and the dialog's `set` is looked up from `sets.items` by id. That gives the refresh path: after a put or delete, call `sets.reload()`, and the new `imageVersion` drives the preview.
- The whole Map items page is Admin-gated by `canManageMapItems(session?.tier)` in `MapItemsPage.tsx:25`, so "non-Admins never see the control" is already satisfied. Add a test on the section or row that the page gate remains, rather than adding a second tier check.
- The `Row` in `SeatSetsSectionView` has Edit and Hide buttons. Add an "Art" button with `aria-label={copy.artLabel(set.name)}`. Note that `SeatSetsSectionViewProps` needs a new `onArt` prop.
- Copy: `mapItemsCopy.art.errors` (`src/ui/copy/mapItems.ts:195-205`) already has the size, PNG, 64 KB and `image_changed` messages. New copy needs the Art button and label, the dialog title, the role headings (Desk and Chair), "Choose PNG", "Remove", the status messages, and the size hint.

## Recommendations
1. **API client** (AC 1, 2). Add `getArtImage(id, role, dir)`, `putImage(id, role, dir, bytes)` and `deleteImage(id, role, dir)` to `seat-sets-api.ts`. Use `encodeURIComponent` on the id, and make sure `seat-sets-api.test.ts` covers URLs, headers and results.
2. **Cache hook.** Add `useSeatSetImages(api, sets)`, with entries built from `sets.flatMap(set => roles x dirs)`. Keep `art ?? emptySetArt()`. Build the entry list from the roles the mode uses, to limit GETs. `useMapItemImages` has the same restriction (it loads only what is needed), so the 4-concurrent limit applies. The dialog could also mount its own hook instance that loads only the one set's entries on open, which avoids fetching every set's art on page load. Prefer this: S3 will do its own fetching for map drawing.
3. **Dialog** (`SeatSetArtDialog.tsx`). Show a Desk section when `setArtRoleUsed(mode, "desk")` and a Chair section when `setArtRoleUsed(mode, "chair")`. For each role, list the directions that pass `setArtDirAllowed(set.deskKey or chairKey, dir)`. Each direction shows a 1x and 2x preview with `imageRendering: pixelated`, a size hint (from `expectedImageSize` or `SET_ART_ITEM`), and Choose and Remove buttons. Remove is disabled when `!hasImage`. Use `<input type=file accept=image/png hidden>` like the Appearance tab.
4. **Upload flow.** Run the client check first. On pass, call `putImage`, then on `saved` update the local set with the returned DTO or call `reload`. On `image_changed`, reload and show the message. On `gone` (404), close the dialog and reload. Disable the controls while busy. Use `role="alert"` for errors, matching the existing code.
5. **Dialog props.** The dialog takes the live set from `sets.items` (like the edit dialog does), so a reload after PUT refreshes the preview through the version bump. Keep the existing `key={set.id}`.
6. **Tests** (R5). Cover the API client, the id helpers (round trip, rejecting `item:` ids, rejecting bad role or dir), the check function (too large, not PNG, bad size, ok), the dialog markup (roles per mode, hidden chair for desk-only, Remove disabled with no image), and a section test for the Art button. Manual: check that a Standard room is unchanged, since this slice changes no drawing code.

## Risks
- The `set:` ids contain `|` and a UUID. The parser must split strictly on three parts, and reject an unknown role or dir, so a malformed id never calls the API.
- A stale `art` object (PUT returns the full DTO but the list may be an older snapshot) could show a stale preview. Always reload after a write, and keep the cache keyed by version.
- `Radios` extraction touches `MapItemEditorAppearance.tsx`, which has its own tests. Keep the markup identical, so those tests stay green.
- Blob URLs leak if the hook is not disposed. Follow the `dispose()` pattern in `useMapItemImages`.
- Hidden sets keep art (Q4), so the Art button must stay available for hidden sets. Q2 says art of an unused role is kept but not shown in the dialog.
- Scope drift (R4): the palette swatch, the map draw fallback and `placement.ts` belong to S3. Do not touch them.

## Open questions
1. Is the desk or chair direction list the same as for map items (`artDirs`)? Check `libraryItem(...).directional` and `artDirAllowed` for the real defaults, since a non-directional item would show one image only.
2. Should the dialog preload all sets' art on page load, or only the open dialog's set? I recommend the open set only.
3. Does a set with a null `deskKey` or `chairKey` (for a mode that does not use that role) need an explicit empty state? `setArtDirAllowed(null, dir)` returns false, so the section would show no directions. The planner should confirm that the role section is skipped when `setArtRoleUsed` is false, and that a role the mode uses always has a key.

Files referenced:
- /home/user/simap/src/ui/mapItems/seat-sets-api.ts
- /home/user/simap/src/ui/mapItems/SeatSetsSection.tsx
- /home/user/simap/src/ui/mapItems/useMapItemImages.ts
- /home/user/simap/src/ui/mapItems/map-item-image.ts
- /home/user/simap/src/ui/mapItems/MapItemEditorAppearance.tsx
- /home/user/simap/src/ui/deviceTypes/image-url-cache.ts
- /home/user/simap/src/lib/seat-sets/art.ts
- /home/user/simap/src/lib/sprites/item-art.ts
- /home/user/simap/src/ui/copy/mapItems.ts
