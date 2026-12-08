# Consult — api-platform-engineer (SIM-111.3, 2026-12-08)

**Consult report for SIM-111.3 (API/contract view).** I read the ticket, the S3 section of the SIM-111 plan, `item-art.ts`, the seat loop in `placement.ts`, `layout.ts` and `lib/seat-sets/art.ts`. I did not run anything.

## Findings
- **S1 has landed.** `src/lib/seat-sets/art.ts` already has `seatSetImageFits`, `SET_ART_ITEM`, `setArtRoleUsed`, `emptySetArt` and `setArtFromRows`. `SeatSetDto.art` is optional and described as "always sent since SIM-111". The editor can therefore read set art from the `SeatSetDto` it already loads. The map and check-in views cannot, so they need a layout-read addition.
- **The layout read carries no art today.** `src/server/layout/layout.ts:85-117` builds `seatShapes[seatId] = {mode, deskKey, chairKey, setId}`. `setId` is null for the Standard fallback, and Standard also resolves through the default-set join. `src/lib/sprites/map-view.ts:145-157` parses `seatShapes` into `SeatShapeRef`. This is the only per-seat set information reaching `placement`.
- **`resolveItemArt`** (`item-art.ts:70-101`) takes an `item` and reads `item.art[dir]`. Its image callback is `image(key, dir, version)` and the cache id is `item:<key>|<dir>`. There is no set-art step.
- **Where `placement.ts` resolves art:**
  - The desk goes through `addRowItem` at `:525`, with `dir = itemArtDir(row, rotation)` and box `footprint` (rotated by `itemBox`).
  - The chair goes through `addRowItem` at `:556`, with `dir = parts.spot.dir` and box `[1,1]`.
  - Both calls sit inside `if (row)` and `if (chairRow)`. A seat with no catalog row has no art step at all.
- **`placedArtEntries` (`item-art.ts:104-130`)** computes the chair direction as `OPPOSITE[ROTATION_DIR[rotation]]`. `placement.ts` uses `parts.spot.dir` for the same chair. Set art must use one direction rule in both places, or preload and draw will disagree.
- **Size checks differ by role.** `imageFits` takes an item `kind` and a box. For a set desk the box is the rotated 2x1 and the kind is `seat`. `seatSetImageFits` takes `{width, height}` and the unrotated `SET_ART_ITEM`. `imageFits` is the guard the ticket names, and it checks width against `32 * box[0]` of the rotated box. The stored set image is validated per direction at upload against the unrotated size, so the two checks may disagree for e/w directions. Check `mapItemImageFits` against `imageFits` for 90 and 270 degree rotations before relying on either.

## Recommendations
1. **Contract for the layout read (AC1).** Add one additive field to the layout response, `seatSetArt: Record<setId, SeatSetArtDto>`, as the plan says. Keep it out of `SeatShapeRef` (the S1 plan adopted this). Fill it with one plain select on `seat_set_art`, scoped `org_id = $1 and seat_set_id = any($2)`, with no lock. Request only the set ids that appear in `seatShapes`, including the default set's id. Reuse `setArtFromRows`.
2. **Parse tolerance in `map-view.ts`.** A missing or malformed `seatSetArt` must parse to `{}`, which is the "previous server" case. Parse defensively, as `seatShapes` already is: unknown roles and dirs ignored, `imageVersion` a non-negative integer, `hasImage` a boolean. It is additive, so no version bump is needed.
3. **Optional set-art step in `resolveItemArt` (AC1, AC2).** Add an optional `setArt?: {hasImage; imageVersion; id: string}` input, tried before `item.art[dir]`. It calls `p.image` with the set image id and returns `{type:"image", src: <set id>}` only if `size && imageFits(...)`. Otherwise it falls through unchanged, which gives AC2. Callers that omit it behave exactly as today, which gives AC3.
4. **Set image id.** Use a new import-free helper `setImageId(setId, role, dir)` returning `set:<id>|<role>|<dir>`, with a `parseSetImageId`. `parseItemImageId` rejects any id that does not start with `item:`, so the two prefixes cannot collide. The cache and loader must branch on `set:` before the device-type uuid fallback. A set id is a uuid, so `set:` keeps the namespaces apart.
5. **`placement.ts`.** Compute the set art per seat from `art.shapes[seat.id].setId` and `seatSetArt`, for desk and chair separately. Apply it only when `setArtRoleUsed(mode, role)` is true, so art kept for an unused role is not drawn (Q2). For the chair, use `parts.spot.dir`. Decide how a seat with no catalog `row` behaves. I suggest set art still applies, or this ticket states that it does not.
6. **`placedArtEntries`.** Add an optional `setArt` argument. Add set entries with the same dir rules as placement. Extract one shared helper for the chair direction so the two cannot drift. Entries need a distinct id shape, either an `ItemArtEntry` variant or a new type. This touches the signature used by `CheckinPage.tsx:134` and `LayoutEditor.tsx:109,115`.
7. **Editor.** The editor reads `SeatSetDto.art`, not the layout read. Keep `art` through the editor's set store. The S1 plan keeps art on PATCH and POST responses for this reason. Make the palette swatch (`lib/layout-editor/palette.ts`) use the same resolver.
8. **Tests.** Cover the following:
   - A Standard or no-art layout gives an identical draw list (`toEqual` against today's output).
   - A set image with the wrong size falls through to the item art.
   - A missing image falls through to the item art.
   - A set with `hasImage:false` is ignored.
   - A desk-only set ignores chair art.
   - The `map-view` parse is tolerant of a missing `seatSetArt`.
   - Rotation coverage for the desk (0, 90, 180, 270).
   - Preload and draw agree on direction for the chair.

## Risks
- **Caching.** Set art needs `imageVersion` in the cache key, as items do. A re-upload bumps the version, and a stale browser or ETag cache would show old art if the loader ignores it. A removed image keeps its version, but `hasImage` is false, so nothing is requested.
- **Layout read cost.** Layout reads run in a snapshot or lock context. A second select adds latency and must stay lock-free. Avoid an N+1.
- **Standard.** Q5 says Standard may carry art, so "Standard unchanged" only holds while the Standard set has no art. Tests must exercise a Standard room with no art, not a Standard room with art.
- **Stale payloads.** A previous-image server sends no `seatSetArt`, or a client sends no set art. Both must degrade silently.
- **Layer rules (R1).** `item-art.ts` must not import `map-items/art`, `library` or `placement`. A new shared helper must stay import-free. `pnpm check:layers` enforces this.
- **Size.** The ticket is marked M, and the plan estimated about 500 lines. Editor and palette wiring could be cut if it grows.

## Open questions
1. Is a seat with no catalog row (`!row`) meant to draw set art? The code path at `placement.ts:534` bypasses `resolveItemArt`.
2. Should art for a role the mode does not use ever draw? Q2 says no. Confirm that the preload also skips it, so it does not fetch unused images.
3. How should hidden sets behave in the layout read? Q4 says their art still draws, so the select must not filter on visibility.
4. Does `mapItemImageFits` (used at upload) agree with `imageFits` for rotated directions? If not, which one wins when art exists but does not pass the draw guard? The ticket says `imageFits` guards the draw.

Files read: `/home/user/simap/work/tickets/SIM-111.3/ticket.md`, `/home/user/simap/work/tickets/SIM-111/plan.md` (S3 section), `/home/user/simap/src/lib/sprites/item-art.ts`, `/home/user/simap/src/lib/sprites/placement.ts` (`:300-620`), `/home/user/simap/src/server/layout/layout.ts` (`:80-140`), `/home/user/simap/src/lib/seat-sets/art.ts`, `/home/user/simap/src/lib/sprites/map-view.ts` (grep only).
