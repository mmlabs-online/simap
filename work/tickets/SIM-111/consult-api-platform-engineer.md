# Consult — api-platform-engineer (SIM-111)

## SIM-111 consult: per-set art per direction (read-only)

### Findings

**Pattern to reuse (map item images, SIM-036.5)**
- Route: `src/app/api/map-items/[key]/art/[dir]/image/route.ts`. PUT, DELETE and GET sit on one file under `withAuth`. PUT and DELETE use `{tier:"admin"}` (:44, :58). GET uses `{tier:"user"}` (:92).
- Order of checks in the PUT handler (:29-41):
  1. Path validation (`artDir`, `isMapItemKey`) gives 404.
  2. `getPool()` gives 503.
  3. `readBytes(req, MAP_ITEM_LIMITS.imageBytes, "image/png")` gives 422 `image_too_large` or `image_not_png` (64 KB).
  4. `parsePng` gives 422 with the validator's code.
  5. Only then the server function runs, which does the DB read, the Drive upload and the compare-and-set.
  This already meets the AC "checked before any DB or Drive call", except for the size-vs-item check (see below).
- Headers: PUT returns 200 with the DTO and `no-store`. DELETE returns 204 with `no-store`. GET sets `Cache-Control: private, no-cache`, `X-Content-Type-Options: nosniff`, `Vary: Authorization` (via the `IMAGE_VARY` constant, because route files must not mention the auth header name), `ETag`, `Content-Disposition: inline`, `Content-Security-Policy: sandbox` and `Content-Length`. A matching `If-None-Match` gives 304 before any Drive call (:77-79).
- Server logic: `src/server/map-items/image.ts`.
  - `setMapItemImage` (:58-129):
    - It does a read-only select of the size, file id and version (:72).
    - It checks the size with `mapItemImageFits` (:74), which needs the item's w and h from the DB. This is the one check that cannot come before the DB.
    - It uploads to Drive with no row lock held (:78).
    - It runs one compare-and-set update guarded by the old file id, the version and w/h (:91-101), and writes the audit row in the same transaction (:107).
    - On a lost race it deletes the new file and returns 409 `image_changed`. If the update ran but audit or COMMIT failed, it keeps the file and logs an orphan (:118).
    - After success it deletes the old file best-effort (:127).
  - `removeMapItemImage` (:132-175):
    - It runs DB first, in a transaction, with `for no key update` on the row (:150).
    - The update bumps the version and nulls the file id. It audits only when a file existed, so removal is idempotent and works with Drive off.
    - The Drive delete is best-effort afterwards.
  - `getMapItemImage` (:187-211) reads under the org scope, builds the ETag (`mapItemEtag`, :181, which is key, dir, version and a 12-char org hash), and answers 304 before Drive. It re-validates PNG structure only, not size.
  - Helpers: `src/server/drive/image-flow.ts` (`etagMatches`, `useDrive`, `mapDriveFailure`, `IMAGE_NOT_FOUND`, `IMAGE_DRIVE_ERROR`), `src/server/map-items/drive-cleanup.ts` (`discardMapItemFiles`, which logs `map_item_drive_orphan` with the key and no file id).
- Per-direction columns on `map_items` (migration `db/migrations/20261125200000_map_items.sql:18-25`):
  - Eight columns: `art_{n,e,s,w}_drive_file_id` (text null) and `art_{n,e,s,w}_image_version` (int not null default 0).
  - A check requires the file id to match `^[A-Za-z0-9_-]{10,200}$` (:40-43). A version >= 0 check follows at :44-46.
  - The `col()` helper (image.ts:39) builds the column name from the closed `Direction` set, guarded by an assert.
- Size rule: `mapItemImageFits` (`src/lib/map-items/art.ts:42`). Width is 32 px times the item's tiles for that direction. Height is 32 px times tiles, up to 32 px taller. `sizeFor` swaps w and h for e and w. Direction rule: `artDirAllowed` (:19).

**Seat sets today**
- Table: `db/migrations/20261203120000_seat_sets.sql:5-31`.
  - Columns: id, org_id, name, mode, desk_key, chair_key, hidden, is_default.
  - `(org_id, id)` is unique.
  - The org-scoped FK to `map_items (org_id, builtin_key)` is `on delete restrict`.
  - It was written as expand-only, with `set local lock_timeout = '5s'` at line 3. Copy that header.
- Set rows have no art columns. `COLS` and `toDto` in `src/server/seat-sets/seat-sets.ts:7-27` are shared by `listSeatSets`, `createSeatSet` and `updateSeatSet`. `updateSeatSet` uses `RETURNING ${COLS}`.
- `updateSeatSet` locks the set `for update` (`edit.ts:155`). The `edit.ts:140-143` comment states the lock order as room, seats, seat_sets `for share`, then map_items.
- Layout save (`src/server/layout/save.ts`):
  - Order: room `for update` (:62), seats `for update` (:72), seat_sets `for share of ss` (:101), then `map_items for key share` in key order (:131).
  - It reads only `mode`, `desk_key`, `chair_key` and `hidden` from the set, not art.
- Layout read (`src/server/layout/layout.ts:83-98`) joins seat_sets per seat for the shape. `ItemArtEntry` and `placedArtEntries` (`src/lib/sprites/item-art.ts:17, 99-125`) key images as `item:<key>|<dir>` (`itemImageId`, :30). They only see item art. The chair is added at the opposite direction (:122).
- Seats POST reads the set with `select hidden from seat_sets ... for key share` (`src/server/seats/seats.ts:379`).
- `resolveItemArt` (`item-art.ts:67-96`) is the fallback chain: item image, then sprite, then library frame, then placeholder. Set art goes in front of that.
- The spec text is `docs/spec-v1.md:651-653`: "set art -> the item's art".
- `PATCH /api/seat-sets/[id]` (`src/app/api/seat-sets/[id]/route.ts:21-36`): id check, then pool, then body, then validate, then server call, with `{tier:"admin"}`.

### Recommendations

1. **Storage (expand-only, High path).** One new forward-only migration that mirrors the `map_items` pattern.
   - Option A (recommended): a child table `seat_set_art (org_id, seat_set_id, slot text check in ('desk','chair'), dir char check in n/e/s/w, drive_file_id text not null with the same regex, image_version int not null default 0, updated_at)`.
     - Primary key `(org_id, seat_set_id, slot, dir)`.
     - FK `(org_id, seat_set_id)` references `seat_sets (org_id, id)` `on delete cascade`. Sets are never deleted per the spec, so `restrict` would also be fine.
     - It leaves `seat_sets`, `COLS` and `toDto` untouched, so the previous image keeps working (R2). It also keeps `updateSeatSet`'s `RETURNING` unchanged.
     - The version must survive remove and re-add, so the ETag never repeats for different bytes. Either keep the row with a nullable file id and an increasing version, or use a `version` counter that is never reset.
   - Option B: 16 more columns on `seat_sets` (`art_{desk,chair}_{n,e,s,w}_*`). It is consistent with `map_items` but wide, and it changes `COLS`. Option A is leaner.
   - Either way:
     - Add the file-id regex check and the version >= 0 check.
     - Add a README entry in `db/migrations/README.md` near :119 (SIM-104 entry).
     - Add a DB test for scoping, and for the FK and unique constraints. `pnpm schema:check` may need an update.
2. **API contract (new route file `src/app/api/seat-sets/[id]/art/[slot]/[dir]/image/route.ts`, same shape as the map-item route).**
   - PUT: body is `image/png`, no-store, returns the updated set DTO or art DTO.
   - DELETE: 204 `no-store`, idempotent.
   - GET: 200 bytes, 304 on a matching ETag, 404 if there is no art. Use `{tier:"user"}`, `private, no-cache` and the same security headers as the map-item route.
   - Path checks come first and give 404: canonical uuid (`isCanonicalUuid`), `slot` in {desk, chair}, `dir` through `artDir`.
   - Slot and direction rules before any DB call, with `artDirAllowed`-style checks on the set's item. The set's mode decides the slot: a `chair` slot on a desk-only set is 422 `not_allowed`.
   - Desk art may use any direction `allowedDirs` permits for the desk item. Chair art should use the chair's directions. The desk and chair keys come from the DB, so the final slot and direction check needs the set row. Do it in the server function after the first select, as `setMapItemImage` does with `artDirAllowed`. Document that it is the one check after a DB read, and that Drive is still not touched before it passes.
   - Cheap checks before any DB or Drive call: byte cap 64 KB, PNG signature and structure, and slot and direction syntax.
   - Size check (`mapItemImageFits` against the set's desk or chair item w and h) needs the DB. Do it in the first read-only select, before the Drive upload, exactly as `image.ts:72-74` does.
   - Expose art presence and version in the seat-set DTO: `art: { desk: {n,e,s,w}, chair: {...} }` with `hasImage` and `imageVersion`, the same as the map-items `art[dir]`. List responses stay small because of the 64 KB cap and the per-org set limit (`SEAT_SET_LIMITS.list`).
3. **Image id and ETag.** Extend `itemImageId`/`parseItemImageId` (`item-art.ts:30-39`) with a set form, for example `set:<setId>|<slot>|<dir>`. A cache keyed by `item:` ids cannot collide because `parseItemImageId` rejects anything else. Add the ETag as `"<setId>-<slot>-<dir>-<version>-<orghash>"` with the same org hash. `apiFetch` Vary on `Authorization` is already handled by `IMAGE_VARY`.
4. **Map resolution.** Extend `resolveItemArt` (or a thin wrapper) to take an optional set-art lookup and try it first. Keep `imageFits` as the guard, so a wrong-size image falls back to item art. Extend `placedArtEntries` (:99) with `(seat, shape.setId)` so the desk and chair entries use the set art when present. `SeatShapeRef` already carries `setId` (`layout.ts:112`). The layout response needs the set's art flags and versions, so `layout.ts:89` and `save.ts` reads should join them, without row locks on the art table. A Standard room (default set, no art) must resolve exactly as before. Add a unit test for that.
5. **Lock order (no change to the global order).**
   - Set and remove should lock the parent `seat_sets` row `for share` or `for key share`, not `for update`. Per-slot art rows can be locked with `for no key update`, as `removeMapItemImage` does. If the child-table option is used, order is: set row (`for share`), then art row. This conflicts with nothing: `updateSeatSet` (`for update` on the set) and layout save (`for share` on the set) both come before any art row in the existing order. `for key share` on the set (seats POST) is compatible with `for share`.
   - Do not take `map_items` locks in the art path except a plain read in the pre-upload select, which is how `setMapItemImage` does it. A plain read is fine because the compare-and-set guards on w and h. In the compare-and-set, also guard on the set's `desk_key` / `chair_key` (the item key changing in `updateSeatSet` must invalidate the size check). Simplest option: take the set row `for share` in the compare-and-set transaction, so a concurrent `updateSeatSet` waits, and re-read the keys there.
   - No row lock across the Drive upload, as in `image.ts:54`.
   - Update the `src/server/README.md:11` lock-order paragraph and the `edit.ts:140` comment.
   - `updateSeatSet` changing desk or chair key or mode: decide what happens to existing art. Preferred: keep the rows, but they will not fit if the new item has a different size. `imageFits` then falls back. Better: refuse nothing and show "art does not fit" in the UI. See Open question 2.
6. **Org scope (R6).** Use `orgQuery(db, scope, ...)` for every statement (`org_id = $1` first) and carry `org_id` on the new table. The Drive folder is already org-scoped through `uploadOrgFile(scope.orgId, ...)`. Name the files `seatset-<id>-<slot>-<dir>-<uuid>.png`. An id from another org gives 404, not 403 (R6).
7. **Audit.** Actions `seat_set.art_set` and `seat_set.art_remove`, entity `seat_set`, `entityId = set id`, meta `{slot, dir, version}`. They are written inside the same transaction as the update, as `image.ts:107` does. A remove that finds no file writes nothing.
8. **R7.** The 401/403 codes come only from `withAuth` (admin tier on PUT and DELETE). The handlers return only 404, 409, 422, 502 and 503. Do not add auth-style refusals after the Drive call. Add them to the routes test (`seat-sets-routes.test.ts`).
9. **Tests (R5).**
   - Unit: validators, the size rule against a set's item, `resolveItemArt` with set art, and a Standard-room regression.
   - Route tests: modeled on `src/app/api/map-items/map-items-image-routes.test.ts`.
   - DB tests: modeled on `src/server/map-items/map-items-image.db.test.ts` for scoping, the compare-and-set race and the version bump.
   - Cleanup: confirm the orphan handling and the Drive-off case.
10. **Cleanup helper.** `discardMapItemFiles` logs the event `map_item_drive_orphan`. Reuse it with a seat-set key, or add a small sibling that logs `seat_set_drive_orphan`.

### Risks

- The size check is data-dependent: it needs the set's desk or chair item w and h, and the set's item can change. A stored image can later become the wrong size for the new item. The map must keep `imageFits` as the draw-time guard (the spec's fallback chain supports that) and the UI must show the state.
- Option B would change `COLS`, `toDto` and `updateSeatSet`'s `RETURNING`, and widens every set read. It is also the riskiest for rollback (the previous image reads fewer columns, which is fine, but any `select *` would break).
- A new join in the layout read (`layout.ts:83-98`) adds cost per room. Fetch art flags in one separate query per layout, not per seat.
- Stale cache: the ETag must include the version, and the version must never reset on remove then re-add, or a client can keep old bytes under a repeated ETag.
- Drive orphans: a failure between upload and commit leaves a file. The existing design logs it and accepts it (OQ-52 equivalent). Keep that, and never log file ids or bytes (R3).
- High path: the migration, `src/server/**` and `src/app/api/**` writes are under `.github/risk-tiers.yml`, so the plan needs Ming's approval before implementation.

### Open questions

1. Child table (Option A) or columns on `seat_sets` (Option B)? I recommend A.
2. When a set's `desk_key` or `chair_key` changes (`updateSeatSet`) and art exists for that slot: keep, delete, or refuse with a domain code? The default I would propose is keep and let `imageFits` handle fallback, with a UI flag. This touches `mayBreakSeats` and `item_in_use`, so it needs a decision.
3. Mode change (e.g. desk_chair to desk): is art of the dropped slot kept or cleared?
4. Is `PUT` response the set DTO (with art flags) or a small art DTO? I suggest the set DTO, so the UI refreshes in one step.
5. Do hidden sets keep serving art? I expect yes (seats of hidden sets keep drawing, spec :645). Confirm.
6. SIM-107 (dependency) status: does the Map items UI already list sets, and where does the art editor sit (`src/ui/mapItems/**` as the ticket says, or a seat-set section)?

Key files: /home/user/simap/src/app/api/map-items/[key]/art/[dir]/image/route.ts, /home/user/simap/src/server/map-items/image.ts, /home/user/simap/src/server/seat-sets/edit.ts, /home/user/simap/src/server/seat-sets/seat-sets.ts, /home/user/simap/src/server/layout/save.ts, /home/user/simap/src/server/layout/layout.ts, /home/user/simap/src/lib/sprites/item-art.ts, /home/user/simap/src/lib/map-items/art.ts, /home/user/simap/db/migrations/20261203120000_seat_sets.sql, /home/user/simap/db/migrations/20261125200000_map_items.sql, /home/user/simap/docs/spec-v1.md (:645-653).
