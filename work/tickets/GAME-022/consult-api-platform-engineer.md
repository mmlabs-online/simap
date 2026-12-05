# Consult — api-platform-engineer (GAME-022)

GAME-022 consult (read-only). No stack change is needed, but one new server module (a PNG decoder) and probably one migration (High path) are.

## Findings

**Existing patterns to copy**
- The device-type image routes are the template: `src/app/api/device-types/[id]/image/route.ts`, `src/server/device-types/image.ts` and `src/server/drive/image-flow.ts`.
  - `PUT` takes a raw `image/png` body through `readBytes(req, cap, "image/png")` (`src/server/request/read-bytes.ts`). It checks the content type, then `content-length`, then caps the size again while streaming.
  - Body refusals are 422: `image_too_large`, `image_not_png`.
  - Order: `withAuth({tier:"admin"})`, then `isCanonicalUuid(id)` (404), then `getPool()` (503), then the body checks, then the service call.
  - The service reads the row org-scoped, uploads to Drive with `uploadOrgFile`, then runs a compare-and-set transaction on `image_drive_file_id`. It writes the audit row in that transaction and deletes the old Drive file best-effort afterwards.
  - A lost race gives 409 `image_changed` and the new file is discarded. Drive failures go through `mapDriveFailure` (502 or 503, never 401/403). `discardImageFile` logs `drive_orphan` on failure.
  - `GET` is `tier:"user"`. It sets the ETag to `"${id}-${version}"`, answers a matching `If-None-Match` with 304 before any Drive call, and re-validates the PNG after the Drive fetch.
  - Response headers: `Cache-Control: private, no-cache`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, `Content-Disposition: inline`, `Content-Length`.
- The GAME-017 wardrobe routes only cover list, `PATCH` (name and hidden), and reorder (`src/app/api/wardrobe-items/route.ts`, `[id]/route.ts`, `order/route.ts`).
  - Their services are in `src/server/wardrobe/edit.ts`. They use `inTx` from `src/server/character-options/edit.ts`, which takes the org catalog lock, then `Abort(refuse(...))`.
  - Audit: `writeAudit` with `entity: "wardrobe_item"` and actions `wardrobe_item.update` and `wardrobe_item.reorder`.
- `WARDROBE_LIMITS` (`src/lib/wardrobe/types.ts`) has `name: 40`, `perSlot`, `bodyBytes` and `orderBodyBytes`. It has no sheet byte cap yet. The comment on `perSlot` says it also caps the upload create.
- No sheet-upload code exists. `ItemRow`, `ITEM_COLS` and `itemToDto` in `src/server/wardrobe/wardrobe.ts` lack the image columns, so the GET needs its own select.

**PNG decode**
- `src/server/sprites/decode.ts` does not exist, and `package.json` has no PNG library. Only `jose`, `next`, `pg`, `react`, `server-only` and `web-push` are dependencies.
- A zero-dependency codec exists in `scripts/sprites/png.mjs`. It is built on `node:zlib`, and `decodePng` handles non-interlaced colour types 0, 2, 3, 4 and 6.
  - It cannot be imported from `src/`, because it is a `.mjs` under `scripts/` and R1 layering applies.
  - It does not check CRC and calls `inflateSync` unbounded. It does not refuse trailing garbage and does not check IHDR before inflating.
- `src/lib/validate/png.ts` `parsePng(bytes)` already does the structural check:
  - signature;
  - every chunk's bounds and CRC;
  - IHDR first with length 13;
  - at least one IDAT;
  - `acTL` refused (APNG);
  - IEND last with nothing after it;
  - it returns `{width, height}` and applies no size limit.
- `src/lib/validate/wardrobe-sheet.ts` `validateWardrobeSheet({slot, recolourable, width, height, data})` already returns `wrong_size`, `missing_frame` (with `cells`), `background_not_transparent` (with `cells`) and `no_index_colours`. `no_index_colours` applies only to top or outfit when `recolourable` is true.

**Schema**
- The `wardrobe_items` table has no licence columns. It has `image_drive_file_id` and `image_version`, `hair_mode` and `recolourable`.
- Constraints that shape create:
  - `wardrobe_items_source_check`: `num_nonnulls(builtin_key, image_drive_file_id) = 1`. A new uploaded item can only be inserted with its Drive file id already set, so on create the Drive upload comes before the insert.
  - `wardrobe_items_slot_hair_mode_check`: `(slot = 'headwear') = (hair_mode is not null)`. A headwear create must supply `hairMode`, and other slots must not.
  - `wardrobe_items_recolour_check`: recolourable only for top and outfit.
  - `wardrobe_items_name_check`: a non-empty name of at most 40 characters.
  - `image_drive_file_id` has no format check in the wardrobe migration, unlike `device_types_image_check`. Consider adding one.

## Recommendations

**Route contract**
1. `POST /api/wardrobe-items/new/sheet` is awkward, because `[id]/sheet` is the only dynamic segment requested. Two clean options:
   - (a) `POST /api/wardrobe-items/sheet` (create) plus `PUT /api/wardrobe-items/[id]/sheet` (replace) plus `GET /api/wardrobe-items/[id]/sheet`. This stays under the `src/app/api/wardrobe-items/[id]/sheet/**` scope and only adds one sibling file. I recommend this one.
   - (b) a single `PUT` on `[id]/sheet` for replace only, with create left to a later ticket. This falls short of the goal "create a new item and/or replace".
2. Request format: raw `image/png` body, with metadata in query parameters. Do not use multipart.
   - Multipart would need a new parser and a bigger body cap, and `readBytes` already works for raw bodies.
   - Create: `?slot=top&name=...&recolourable=true&hairMode=full&licence=confirmed` (`hairMode` only for headwear).
   - Replace: `?licence=confirmed&recolourable=...`. The slot is fixed by the row and the name is unchanged. Allow `recolourable` to be changed here only if the validator is re-run against it.
   - Validate the query in a pure `src/lib/validate/wardrobe-sheet-upload.ts` with strict parsing: reject unknown parameters, accept the exact literal `licence=confirmed`, and reuse `WARDROBE_LIMITS.name`.
   - A name in a query string is slightly ugly. If Ming wants it, an alternative is a custom request header such as `X-Wardrobe-Meta` carrying a small JSON value, but query parameters are simpler to test.
3. Order of checks (no DB or Drive call before step 7):
   1. `withAuth` (admin tier).
   2. For replace: the UUID shape (404).
   3. The query validator (400 `invalid_request` for malformed or unknown parameters or a bad slot, name or hairMode).
   4. `readBytes(req, WARDROBE_LIMITS.sheetBytes = 65536, "image/png")`. Too large gives 422 `image_too_large`, a wrong content type or an empty body gives 422 `image_not_png`, and a stream read error gives 400. This matches the device-type route, where the body refusals are 422.
   5. `parsePng` (signature, CRC, `acTL`, IEND), then an early IHDR check against `wardrobeTemplate(slot).width/height`. This gives `wrong_size` before inflating.
   6. `decodeSheet` (see below), then `validateWardrobeSheet`.
   7. The licence check (see below).
   8. Only then `getPool()` and the DB or Drive calls.
   The 503 for a missing pool should come after the pure checks, so a refusal never depends on infrastructure.
4. Refusal codes:
   - 422: `image_too_large`, `image_not_png`, `wrong_size`, `missing_frame`, `background_not_transparent`, `no_index_colours`, `licence_not_confirmed`. Return `cells` as additional JSON only if `apiError` supports an extra field. Otherwise leave the labels out of the response and log them.
   - 400: `invalid_request` for a malformed query, or a read failure.
   - 404: unknown or other-org item id (never 403).
   - 409: `image_changed` on a lost race, and `slot_full` (or the code used by GAME-017 for the cap) at `WARDROBE_LIMITS.perSlot`.
   - 502 or 503: Drive.
   - 401 and 403 only from `withAuth` (R7).
   - Licence ordering: `licence_not_confirmed` is checked after the PNG and sheet checks, or before them? Either is legal. I suggest checking it right after the metadata parse and before the decode, because it is cheap and avoids doing the decode work when the confirmation is missing.
5. Create under `inTx` (org catalog lock) from `src/server/character-options/edit.ts`:
   - count the slot's items and refuse at `perSlot` (the existing refusal code, from GAME-017);
   - sort = max(sort) + 1;
   - insert with `image_drive_file_id`, `image_version = 1`, `hair_mode`, `recolourable`, `hidden = false`.
   Because the Drive file must exist first, hold no lock across the upload: pre-check the cap, upload, then take the lock and re-check the cap, and delete the Drive file if refused. This is the same compare-and-set idea as `setDeviceTypeImage`.
6. Replace: use the `setDeviceTypeImage` pattern (read the current file id, upload, then update `where image_drive_file_id is not distinct from $old`, bump `image_version`, audit, then `discardImageFile(old)`).
   - Refuse a builtin item (`image_drive_file_id` is null and `builtin_key` is not null) with 422 or 409, for example `not_allowed`. The `source_check` would otherwise fail on the update path, because it demands exactly one of the two columns.
   - Acceptance criterion "bumps the version and cleans the old file" is met by this.
7. GET `[id]/sheet`: `tier:"user"`, ETag `"${id}-${image_version}"`, `Cache-Control: private, no-cache`, and the same headers as the device-type route. Add a re-validation on the fetched bytes (`parsePng` is enough). Builtin items give 404 (they use the packed atlas). Hidden items remain fetchable for members, since members may still wear a hidden item; confirm this with Ming.
8. Decoder: add `src/server/sprites/decode.ts` (starts with `import "server-only"`, as R1 requires for server files). Port the logic of `scripts/sprites/png.mjs` `decodePng` (no new dependency, `node:zlib` only), with these hardening changes:
   - run it only after `parsePng` has passed;
   - refuse interlace, and refuse bit depths or colour types other than the supported ones, mapping any failure to 422 `image_not_png` (or a separate `image_unsupported`);
   - `inflateSync(idat, { maxOutputLength: (stride + 1) * h })` to stop a decompression bomb (64 KB input could inflate to hundreds of MB if IHDR were not checked first; the IHDR size check plus `maxOutputLength` bounds it);
   - handle trailing or short inflated data as a refusal, not an exception;
   - handle `tRNS` for colour types 0 and 2 if needed (the script ignores it for those types, so a PNG that is RGB with a `tRNS` colour key decodes opaque). Decide whether to refuse or support it. Refusing is safer.
   - Expected input: `sprites:template:wardrobe` outputs RGBA8, but artists may export palette PNGs, so support type 3 (as the script does) and type 6.
   Do not add `pngjs`, `upng` or `sharp`. If Ming prefers a library, that is a stack decision to flag, not to take.
9. Migration (High path, R2), expand-only: `alter table wardrobe_items add column licence_confirmed_by text null, add column licence_confirmed_at timestamptz null`. Add `check ((licence_confirmed_by is null) = (licence_confirmed_at is null))`.
   - Builtin rows keep both null; uploaded rows set both. Do not add `not null`, so the previous image still works. The `source_check` may be extended in a later migration, not now.
   - On replace, refresh both fields (a new confirmation per sheet) and audit it.
   - Record the confirmation in audit `meta` too: `{ slot, name, recolourable, version, licenceConfirmed: true, size: bytes.length }`. Actions: `wardrobe_item.create` and `wardrobe_item.sheet_replace` (entity `wardrobe_item`). The audit alone does not satisfy "stored", so keep the columns.
   - Update `db/migrations/README.md`, and run `pnpm schema:check` and `pnpm migrate:smoke`.
10. Org scoping (R6): every query goes through `orgQuery` with `org_id = $1`, and the Drive upload uses `uploadOrgFile(scope.orgId, ...)`. The actor is `ctx.sub`. The tier is `admin` on POST and PUT, and roles come only from `withAuth`.
11. Drive file name: `wardrobe-${id}-${randomUUID()}.png`. For create the id is not known before the insert; either generate the item `id` in the route with `randomUUID()` and insert it explicitly, or use `wardrobe-new-${randomUUID()}.png`. The first keeps the orphan log useful.
12. Tests (R5):
    - Unit: `decode.ts` on fixtures (RGBA, palette, interlaced refusal, bomb, truncated); upload query validator; the route-level order of checks with a mocked pool and drive asserting no calls on refusals (copy the shape of `src/app/api/device-types/image-routes.test.ts` and `src/app/api/wardrobe-items/wardrobe-items-routes.test.ts`).
    - DB tests: create at the cap, replace race, builtin refusal, cross-org 404, audit rows, licence columns.
    - Fixtures: build sheets with `encodePng` from `scripts/sprites/png.mjs` (already used by test code under `scripts/`) or `src/test/photo-fixtures.ts`.
    - Update `.claude/loop.config.md` Checks only if a new script is added (none expected).

## Risks
- Decompression bomb and CPU: mitigated only if IHDR and `maxOutputLength` are enforced before inflate. The decode is synchronous in the request thread, but a template-size sheet is small.
- Create has no row to lock before the Drive upload, so two concurrent creates at `perSlot - 1` can both upload; the in-transaction re-check and the discard of the loser's file handle it. Orphans are possible if the process dies between upload and commit (logged as `drive_orphan`, same as device types).
- R7: the route must not return a 401 or 403 after the Drive upload. Drive 401/403 must map to 502 or 503 through `mapDriveFailure` (already does).
- `apiFetch` re-sends once on 401/403, and a raw PNG body is re-sendable, so a late 401/403 would repeat a create. Keep every auth refusal before any side effect.
- The migration puts the ticket on the High path (plan-approval gate, Ming approves the plan).
- `image_version` starts at 0 for builtins and a new upload should start at 1, so the ETag never equals a builtin's. Also keep the ETag unique across replaces (version only goes up).
- The decoder is new security-sensitive parsing code; the validator code is shared with the browser (GAME-023), so keep the `WardrobeSheetInput` contract unchanged.

## Open questions
1. Route shape: sibling `POST /api/wardrobe-items/sheet` for create (option a), or replace-only now?
2. Is raw PNG with query-string metadata acceptable, or does Ming want multipart? (A stack-neutral change, but multipart needs a parser.)
3. Is the licence confirmation a per-sheet text statement (stored as who and when only), or should a licence text or source URL also be stored? I assumed who and when only, per the ticket.
4. May a replace change `recolourable` (and a headwear `hairMode`)? I suggest recolourable yes (re-validated), hairMode via the existing `PATCH` only if it supports it (today it does not).
5. Must the 422 body carry the offending `cells` labels? This needs a small `apiError` extension if it does not support extra fields.
6. Should a hidden item's sheet stay readable by non-admin members? (Needed to render members who still wear it.)
7. Which code does GAME-017 use for the per-slot cap refusal (`WARDROBE_LIMITS.perSlot`)? I did not find it in the files I read. Reuse it.

Files read: `/home/user/simap/work/tickets/GAME-022/ticket.md`, `/home/user/simap/src/app/api/device-types/[id]/image/route.ts`, `/home/user/simap/src/server/device-types/image.ts`, `/home/user/simap/src/server/drive/image-flow.ts`, `/home/user/simap/src/server/request/read-bytes.ts`, `/home/user/simap/src/lib/validate/png.ts`, `/home/user/simap/src/lib/validate/wardrobe-sheet.ts`, `/home/user/simap/src/server/wardrobe/edit.ts`, `/home/user/simap/src/server/wardrobe/wardrobe.ts`, `/home/user/simap/src/lib/wardrobe/types.ts`, `/home/user/simap/scripts/sprites/png.mjs`, `/home/user/simap/db/migrations/20261204200000_wardrobe_items.sql`.
