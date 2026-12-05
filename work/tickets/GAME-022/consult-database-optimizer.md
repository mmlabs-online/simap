# Consult — database-optimizer (GAME-022)

## Findings

**Migration for licence confirmation: not needed.** Spec VIS-07 (docs/spec-v1.md:1488-1489) says "who confirmed and when is stored and audited". The audit row can hold both: `writeAudit` (src/server/audit/write.ts) stores actor_sub and a timestamp, and its meta is a jsonb of codes, field names and counts. The sheet is replaceable and there is no per-item licence state in the spec. A column would hold only the latest confirmation and would add a High-path migration. The ticket itself says "if needed".
- Recommendation: audit-only. Use action `wardrobe_item.sheet_set` (or `.create`), entity `wardrobe_item`, meta `{slot, version, licenceConfirmed: true}`. Actor and time come from `actor_sub` and `created_at`.
- Open question for Ming: does "stored" accept the audit row, or does he want queryable columns on the item?
- If columns are wanted, the expand-only shape is: `alter table wardrobe_items add column licence_confirmed_by uuid null, add column licence_confirmed_at timestamptz null`. The previous image ignores them. Add no NOT NULL and no check tying them to `image_drive_file_id`. A later contract step can add `check (image_drive_file_id is null or licence_confirmed_at is not null)` as `NOT VALID`, then validate it. Start the file with `set local lock_timeout = '5s'` like db/migrations/20261204200000_wardrobe_items.sql. The ticket becomes a High path, so Ming approves the plan. Update the "later run applies" list in scripts/schema-check.mjs (~line 203). Add a `schema-check` section after "26 wardrobe items" (~line 2429+) checking the columns exist, are nullable, and that a row with a licence set is accepted.

**GAME-017 columns and constraints (db/migrations/20261204200000_wardrobe_items.sql).**
- `wardrobe_items_source_check` is `num_nonnulls(builtin_key, image_drive_file_id) = 1`.
- Gaps: unlike device_types (CHECK `^[A-Za-z0-9_-]{10,200}$`) and the map-item art columns, there is no format check on `image_drive_file_id` and none for `image_version >= 0`.
- Adding them would be a migration. Prefer validating the file id in code (the Drive client returns it) and leave it.
- Other constraints a new item must satisfy:
  - `slot_hair_mode_check`: `(slot='headwear') = (hair_mode is not null)`, so the headwear hair mode must come with the upload.
  - `recolour_check`: only top and outfit can be recolourable.
  - `name_check`: not blank, at most 40 characters.
  - `sort integer not null`.
  - `(org_id, id)` is unique.

**Create versus replace.** There are two operations, and the route layout matches.
- Create: a new row per upload, `POST /api/wardrobe-items` (slot, name, hairMode, recolourable, licence flag, bytes). The ticket lists only `[id]/sheet/**`, so a create route, or an "upload with no id" path, must be added to the file list or agreed.
  - Insert under `inTx(db, scope, …)`, which already takes `lockOptionCatalog`.
  - Cap: `select count(*) from wardrobe_items where org_id=$1 and slot=$2` against `WARDROBE_LIMITS.perSlot`, then refuse 409 `option_limit`. The cap must count hidden items, since items are never deleted (D136).
  - `sort = coalesce(max(sort),-1)+1` is safe under the org lock.
  - Insert `image_drive_file_id = <new>`, `builtin_key = null`, `image_version = 1`. GAME-017 defaults it to 0. Choose one convention, say it in the plan, and keep ETag and tests consistent.
  - `characterOptionConflict` in pg-error.ts already maps constraint violations. Check that source_check and hair_mode_check are not mis-mapped.
- Replace: `PUT /api/wardrobe-items/[id]/sheet`. Load the item scoped by org (404 if missing).
  - Builtin items (`builtin_key` not null): refuse 422 `not_allowed`, because the source check forbids both columns. The alternative is to forbid a builtin override entirely. Say so in the plan.
  - Replace keeps slot, hair_mode and recolourable fixed. Changing them means a different template, so the checker must run against the stored slot. Accept hairMode only on create, or define it explicitly on replace.
  - Update with `image_drive_file_id=$new, image_version=image_version+1, updated_at=now()`, compare-and-set on the old file id and version.
- Code placement: put the new service in `src/server/wardrobe/` (a new `sheet.ts`). `src/server/wardrobe/edit.ts` imports `inTx`, `Abort`, `refuse` and `EditRefusal` from character-options/edit.ts. The new refusals (`licence_not_confirmed`, `missing_frame`, `no_index_colours`, `image_not_png` and others) are not in its `EditRefusal` code union, so widen the union, or return a separate refusal type like `MapItemImageRefusal` and map to it in the route. Also add the new codes to `API_ERROR_CODES` (src/lib/api/error.ts) and src/ui/copy/api.ts, as SIM-036.5 did.

**Drive and DB ordering (SIM-036.5 pattern, plan A1).** The reference implementations are src/server/map-items/image.ts `setMapItemImage` and src/server/device-types/image.ts `setDeviceTypeImage`.
1. Check everything pure first (header, size, decode, validator, licence flag). Any refusal is a 422 before any DB or Drive call.
2. Do an unlocked read of the current file id and version (replace), or of the slot count (create, which the transaction re-checks).
3. Upload to Drive with `useDrive(drive).uploadOrgFile(scope.orgId, {name: "wardrobe-<id|uuid>-<randomUUID>.png", mimeType: "image/png", bytes})`. The server picks the name. Map Drive failures with `mapDriveFailure`, so they become 502/503 and never 401/403.
4. Run one short transaction: `inTx` (lock) → cap check or compare-and-set → insert/update → `writeAudit`. Track an `applied` flag.
5. On error: if `applied`, keep the file and log an orphan (the COMMIT outcome is unknown). Otherwise `discardMapItemFiles`-style best-effort delete of the new file, then rethrow.
6. If the compare-and-set loses, return 409 `image_changed` and delete the new file. If the cap is hit, return 409/422 and delete the new file.
7. After commit, best-effort delete of the old file. It never throws and logs a key-only orphan event.
- `discardMapItemFiles(drive, ids, key)` in map-items/drive-cleanup.ts is generic apart from its log event name. Reuse it, or add a wardrobe twin with event `wardrobe_drive_orphan`. Do not duplicate the logic.
- R7: every 401/403 comes from `withAuth` (tier `admin`) before the body is read. After the first side effect only 2xx, 409, 422 and 5xx can occur. The drive_auth failure is never 401/403.
- Drive off or unconfigured: 503 `images_unavailable`, produced by `useDrive`.
- Cap check on create and Drive: the cap fails after the upload and orphans a file that is deleted at once. To avoid the extra upload, do a pre-check count in step 2 (a cheap early 409), and keep the in-transaction count as the authority.

**Lock order.**
- `lockOptionCatalog` runs `wardrobe_items_seed` (which touches the catalog marker), then `select … from character_option_catalogs for update`. Its documented order is "seed, catalog, option, member".
- The new transaction must go through `inTx` first, then lock the item row (`for update` or `for no key update`) or insert, then write the audit. It must never lock the item before the catalog.
- No lock may be held across the Drive call. Do the read-only select outside any transaction (as SIM-036.5 does).

**ETag and serving: `GET /api/wardrobe-items/[id]/sheet`.**
- Tier `user`. Load the item scoped by org and by `image_drive_file_id is not null`; any other case returns 404 (cross-org 404 as well).
- ETag is `"wi-<id>-<image_version>-<orgHash>"` (see `mapItemEtag`). Answer a matching `If-None-Match` with 304 before any Drive call, using `etagMatches` from image-flow.ts.
- Headers: `Cache-Control: private, no-cache`, fixed `Content-Type: image/png`, `X-Content-Type-Options: nosniff`, `Vary: Authorization`. Copy the route src/app/api/map-items/[key]/art/[dir]/image/route.ts, including `IMAGE_VARY`. Re-check the structure with `parsePng`, not the size.
- Include `image_version` in the DTO or layout payload, because open maps get the sheet "at the next layout load".
- Hidden items must still be served, because a hidden item that is worn still draws.

**Server decode.**
- `src/server/sprites/decode.ts` does not exist. package.json has no PNG library, and a new dependency would change the stack (Ming's decision). Use `node:zlib` `inflateSync` to implement unfilter for colour type 6 (and 3 with tRNS if the template allows indexed). Bound the inflate with `maxOutputLength` and check width × height first.
- Reuse `parsePng` (src/lib/validate/png.ts) for the signature, chunks, CRC and acTL check. Make the header check there, before any DB call.
- Per-cell frame checks and the index-colour check need the template geometry from src/lib/sprites/wardrobe-template.ts (`wardrobeTemplate(slot)`, cell 32, pad 4, label 8). The validator itself is pure: put it in `src/lib/validate/` or `src/lib/sprites/`. Only the decode (zlib) goes in server code, and it needs `import "server-only"`. `node:zlib` must not enter `src/lib`, which stays pure for R1.
- Check three things first: the decompression-bomb limit, 64 KB streamed with `readBytes` (src/server/request/read-bytes.ts), and the multipart-versus-raw-body choice. Raw `image/png` plus query or header fields avoids a multipart parser. Licence and meta fields must be readable before the body decode, and the licence 422 must come before any DB or Drive call.

**Tests and schema-check.**
- No migration means schema-check.mjs needs little: an extra check that a row with `image_drive_file_id` set and `image_version = 1` is accepted, and that the pair (`builtin_key` and a file id) is refused. Both are already covered by "26 an uploaded-style row" and `refuse26({key:null})` and `refuse26({file:"f1"})`.
- Unit tests, with a fake `Db` and fake `OrgDrive` that record call order, in a new src/server/wardrobe/sheet.test.ts:
  - every refusal makes no DB call and no Drive call (header, APNG, size, licence, missing_frame, no_index_colours);
  - the order is select, upload, tx, delete-old;
  - failed audit means the file is kept when applied;
  - CAS loss gives 409 and deletes the new file;
  - the cap gives a refusal and deletes the new file;
  - every Drive failure maps to 502/503.
- A db test, src/server/wardrobe/sheet.db.test.ts, in the style of device-types/image.db.test.ts, against real Postgres with a fake `OrgDrive`:
  - another org's item gives 404 with no Drive call;
  - the version bumps by 1;
  - the cap is enforced at `perSlot`, counting hidden items;
  - builtin replace is refused;
  - licence audit meta is present;
  - concurrent creates cannot exceed the cap (the org lock).
- Also: a route test (tiers, 422 cases do not call the service or `getDrive`, GET headers, 304), `routes-guarded.test.ts` picks up new routes automatically, and a decode and validator unit test on fixtures. `pnpm check:layers`, `pnpm typecheck`, `pnpm test` and `pnpm test:db` all need to pass.

## Recommendations
1. No migration; audit-only licence. This makes it a Medium path with no gate beyond `plan-approval`, unless Ming wants columns.
2. Add the create endpoint to the plan's file list. The ticket's Files line covers only `[id]/sheet/**`.
3. Follow SIM-036.5: read, upload, one compare-and-set transaction through `inTx`, post-commit best-effort delete, `applied` flag, 409 `image_changed`. Add a pre-check of the per-slot cap.
4. Put the pure frame and index-colour validator in `src/lib`. The zlib decode goes in `src/server/sprites/decode.ts`. No new dependency.
5. Define the refusal types and error codes: `missing_frame` (with the named cells in a safe field), `no_index_colours`, `licence_not_confirmed`, `image_not_png`, `image_bad_size`, `image_too_large`, `image_changed`, `images_unavailable`, `drive_error`, plus the cap code `option_limit`.
6. Decide the `image_version` convention for the first upload (0 or 1) and write it down.

## Risks
- Decompression bomb or oversized dimensions in the server decode: bound the output and check the header dimensions before inflating.
- A large slot catalogue combined with hidden items never being deleted fills the cap permanently. Admins can hide but not free a slot, so ask Ming whether that is acceptable.
- A late 401/403 would repeat a write via `apiFetch`'s resend. Keep all auth in `withAuth`, and make the licence/validation refusals 422.
- Orphan Drive files on crash between upload and commit. This is accepted in SIM-036.5, so leave it as known. A reconcile job is a possible follow-up.
- Items worn by members whose sheet is later replaced: the new version appears at the next layout load. Confirm GAME-021 uses `image_version` in its cache key.

## Open questions
- Does audit-only satisfy "stored", or are columns wanted (making it a High path)?
- May a builtin item's art be replaced by upload? If it may, the source check forbids both columns, so this would need a different design (a separate override column or table, which is a migration).
- Create via `POST /api/wardrobe-items` (new route) or something else?
- First-upload `image_version` 0 or 1?
- Upload transport: raw PNG body plus query/header fields, or multipart?
- Is a new PNG dependency acceptable if hand-rolling the unfilter is unwanted? The stack rule says Ming must decide.

Files read: /home/user/simap/work/tickets/GAME-022/ticket.md, /home/user/simap/db/migrations/20261204200000_wardrobe_items.sql, /home/user/simap/src/server/character-options/edit.ts, /home/user/simap/src/server/wardrobe/edit.ts, /home/user/simap/src/server/map-items/image.ts, /home/user/simap/src/server/map-items/drive-cleanup.ts, /home/user/simap/src/server/device-types/image.ts, /home/user/simap/src/lib/wardrobe/types.ts, /home/user/simap/scripts/schema-check.mjs, /home/user/simap/work/tickets/SIM-036.5/plan.md, /home/user/simap/docs/spec-v1.md (VIS-07, lines 1476-1493).
