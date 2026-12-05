Status: READY

# Plan — SIM-111: Per-set art per direction for a seat set's desk and chair (slice 1 of 3: storage + image API + DTO)

## Scope summary
- `docs/spec-v1.md:651-653` (LAY-07 phase 2): "**Per-set art.** A set may carry its own art per direction for its desk
  and its chair, with the LAY-07 custom image rules; fallback: set art → the item's art (then the "Art per item"
  order). This gives several looks per org without new item kinds (D66 (1) stays)."
- `docs/spec-v1.md:626-631` (LAY-07 custom image rules): "PNG only (no APNG: an `acTL` chunk is refused), width = 32 ×
  the item's width in tiles for that direction, height = 32 × its height, or up to 32 px taller for an upward overhang
  ...; at most 64 KB. Stored in Google Drive and served behind the bearer exactly like device type images (SIM-036.5:
  header checked on the server before any DB or Drive call, server-chosen file name, org-scoped, ETag,
  `private, no-cache`). Removing an image falls back to the next art source."
- `docs/spec-v1.md:641-646`: "Any member reads them (the map needs them); only an Admin changes them. Every change is
  audited (SYS-03) and org-scoped (R6). ... placed seats of a hidden set keep drawing and working".
- `docs/spec-v1.md:647-650`: desk item "of library group `desk` with the 2 × 1 footprint", chair item "of group
  `chair`, 1 × 1".
- `docs/spec-v1.md:662-663` / D107 (6): "Changing a set's mode or its desk item is refused with 409 `item_in_use` while
  any seat uses it ...; rename, art, swapping the chair item and hide/show are allowed (OQ-88)."
- `docs/spec-v1.md:667-669`: "auth refusals only from the auth wrapper, domain refusals 409/422 (R7); schema changes
  expand-only (R2)."
- `work/decisions.md:114` D107 (2): "desk = catalog item of group `desk`, 2 × 1 only this phase; chair = group `chair`,
  1 × 1; per-set art per direction with fallback to the item art."

### Key fact that shapes this plan
A set's desk is always a 2 × 1 library item of kind `seat` and its chair always a 1 × 1 item of kind `chair`
(`seatSetItemOk`, `src/lib/validate/seat-sets.ts:67-72`; both kinds are `fixedSize`, `src/lib/map-items/library.ts:41`,
so the catalog row can never be resized). The pixel size a set image must have therefore depends only on **role and
direction**, never on DB data. So the **size, format and 64 KB checks all run in the route handler before any DB or
Drive call** (fully meets AC 1), and a stored set image can never become the wrong size when the set's chair is swapped
or (with no seats) its desk or mode changes.

## Acceptance criteria → verification
This plan is slice 1 (see Split proposal). "S2" / "S3" mark the parts delivered by the later slices.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Admin uploads or removes a PNG per direction for a set's desk and chair; same size, format and 64 KB rules as map item images, checked before any DB or Drive call. | API: `seat-set-art-routes.test.ts › PUT 422: too large (Content-Length and streamed), wrong type, garbage, APNG; the service is not called`, `› PUT 422 image_bad_size per role and direction; the service is not called`, `› a valid PNG of exactly 64 KB and the right size reaches the service`. Rules: `src/lib/seat-sets/art.test.ts › seatSetImageFits …`. Storage: `seat-set-art.db.test.ts › upload creates the row …`, `› replace, remove, second remove, re-upload …`, `› a role the set's mode does not use gives 422 not_allowed and no Drive call`. **UI part (choose/remove/preview per direction in Map items) = S2.** |
| 2 | Stored and served like map item images (org-scoped, bearer, ETag, `private, no-cache`). | `seat-set-art-routes.test.ts › GET 200 headers: image/png, nosniff, private no-cache, Vary, ETag, inline, sandbox, length` and `› GET 304 keeps the ETag and cache headers`; `seat-set-art.db.test.ts › get returns the bytes with ETag "set-<id>-<role>-<dir>-<version>-<org>" …`, `› org B gets 404 on PUT, DELETE and GET …`, `› If-None-Match answers 304 before any Drive call`. Bearer: GET goes through `withAuth({tier:"user"})`. |
| 3 | Maps draw set art first, then the item's art, then the existing fallback. | **S3** (not in this slice). This slice only exposes the data the map needs (`SeatSetDto.art`, the GET endpoint). |
| 4 | Every change is audited; non-Admins get 403 from the auth wrapper. | `seat-set-art.db.test.ts › upload … audit seat_set.art_set {role, dir, version} with entity_id = set id`, `› … remove audits seat_set.art_remove; a second remove writes no audit`; `seat-set-art-routes.test.ts › PUT and DELETE with a user or manager token give 403 and never call the service; a user may GET`, `› service refusals map to 404/409/422/502/503 only (never 401/403)`. |
| — | Standard room unchanged (ticket Test plan). | This slice changes no draw code. `seat-sets.test.ts › maps a row to the DTO` gains an empty `art`; every existing map/placement test is untouched and must stay green. |

## Ming verification after merge
- After deploy, the migration `20261203200000_seat_set_art.sql` applies cleanly (expand-only; nothing visible changes).
- Optional, against real Google Drive (hosted service): `PUT /api/seat-sets/<Standard id>/art/desk/s/image` with a
  64 × 32 PNG as an Admin, then `GET` it, then `DELETE` it. Visible checks (Map items dialog, map drawing) come with S2 and S3.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261203200000_seat_set_art.sql` | **New.** Table `seat_set_art` (see Data model). | Storage (AC 1, 2); R2 expand-only. | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | Add an entry after the SIM-093.6 entry (`:138-140`): table, constraints, why the FK is safe (we already hold `for share` on the set), forward-only, rollback note. | Migration docs convention. | No |
| `scripts/schema-check.mjs` | `:189-192` add `"1 later run applies seat_set_art"`; `:238` add `"seat_set_art"` to the count list; new section `// 22 seat set art (SIM-111)` before `// extras` (`:1912`). | `pnpm schema:check` must cover new constraints (loop.config Prepare). | No |
| `src/lib/seat-sets/types.ts` | Add `SEAT_SET_ART_ROLES`, `SeatSetArtRole`, `SeatSetArtImage = {hasImage; imageVersion}`, `SeatSetArtDto = Record<role, Record<Direction, SeatSetArtImage>>`; `SeatSetDto.art?: SeatSetArtDto` (optional, doc: always sent by the server since SIM-111; absent from a previous-image server); `SeatSetState = Omit<SeatSetDto, "id" \| "art">` (`:17`). | DTO carries art presence + version (AC 2; S2/S3 consume it). | No |
| `src/lib/seat-sets/art.ts` | **New, pure.** `seatSetArtRole(s)`, `SET_ART_ITEM` (`desk: {kind:"seat", w:2, h:1}`, `chair: {kind:"chair", w:1, h:1}`), `seatSetImageFits(role, dir, px)` (wraps `mapItemImageFits`), `setArtRoleUsed(mode, role)`, `setArtDirAllowed(itemKey, dir)` (`libraryItem` + `artDirAllowed`), `emptySetArt()`, `setArtFromRows(rows)`. | Validators before DB (AC 1); one rule shared by server now and UI in S2. | No |
| `src/lib/seat-sets/art.test.ts` | **New.** Unit tests below. | R5. | No |
| `src/server/seat-sets/art.ts` | **New.** `setSeatSetImage`, `removeSeatSetImage`, `getSeatSetImage`, `seatSetArtEtag`, mirroring `src/server/map-items/image.ts:53-211`. | AC 1, 2, 4. | No |
| `src/server/seat-sets/art.test.ts` | **New.** Mocked-db tests of SQL order / lock clauses / no Drive call on refusal. | Lock order and R7 without a DB. | No |
| `src/server/seat-sets/drive-cleanup.ts` | **New** (~15 lines). `discardSeatSetFiles(drive, ids, setId)`; logs `{event:"seat_set_drive_orphan", setId}` (no file id, R3). | Same best-effort cleanup as `map-items/drive-cleanup.ts`, correct event name. | No |
| `src/server/seat-sets/seat-sets.ts` | Add `loadSetArt(db, scope, ids)` (one `orgQuery` on `seat_set_art`, `org_id = $1 and seat_set_id = any($2::uuid[])`, no lock) and `withArt(dto, art)`; `listSeatSets` (`:30-43`) attaches `art` to every set (skip the query when there are no sets). `COLS`/`toDto` unchanged. | DTO art (AC 2). | No |
| `src/server/seat-sets/seat-sets.test.ts` | `maps a row to the DTO` (`:20-42`): mock dispatches on SQL; expect `art: emptySetArt()` and one set with art from rows; new test that the art query is scoped by `$1` and bound to the scope org. | R5, R6. | No |
| `src/server/seat-sets/edit.ts` | `createSeatSet` returns `{...dto, art: emptySetArt()}`; `updateSeatSet` (both the no-op return `:166` and the updated DTO `:190`) attaches `loadSetArt` read inside the tx. Update the lock-order comment `:139-143` to add "→ seat_set_art" after seat_sets and note that the art writer takes the set `for share`. | PATCH/POST answers keep art so the UI does not lose it (S2). | No |
| `src/server/seat-sets/edit.test.ts` | Adjust any expectation affected by the extra art `select` (the fake answers `{rows: []}` for it); add "PATCH response carries art". | R5. | No |
| `src/server/README.md` | `:11` lock-order line: add "Seat set art: `seat_sets` row `for share` → `seat_set_art` row; `updateSeatSet` locks the set `for update` and never touches art." | Documented global lock order. | No |
| `src/app/api/seat-sets/[id]/art/[role]/[dir]/image/route.ts` | **New.** PUT / DELETE (`tier:"admin"`), GET (`tier:"user"`), same shape and headers as `src/app/api/map-items/[key]/art/[dir]/image/route.ts:1-93`. | AC 1, 2, 4. | No |
| `src/app/api/seat-sets/seat-set-art-routes.test.ts` | **New.** Route tests modelled on `map-items-image-routes.test.ts`. | R5, R7. | No |
| `src/server/seat-sets/seat-set-art.db.test.ts` | **New.** DB tests modelled on `map-items-image.db.test.ts` (reuse its `makePng`/`fakeDrive` pattern, fixtures from `@/test/db/fixtures`). | Storage, scoping, race, audit (AC 1, 2, 4). | No |
| Existing tests that `toEqual` a full set DTO from the server (if any in `seat-sets.db.test.ts`, `seat-sets-edit.db.test.ts`) | Add `art` to the expectation or switch to `toMatchObject`. | DTO gained a field. | No |

Not touched in this slice: `src/lib/sprites/**` (incl. `placement.ts`, `item-art.ts`), `src/server/layout/**`,
`src/ui/**`, `src/server/map-items/**`.

## Data model / migration
New file `db/migrations/20261203200000_seat_set_art.sql` (forward-only, expand-only, one transaction):

```sql
-- SIM-111 (LAY-07 phase 2 per-set art, D107 (2)): one row per seat set, role and direction that has (or had) a custom
-- image. Expand-only: a new table; no existing table, column or constraint changes. The previous image never reads it.
set local lock_timeout = '5s';

create table seat_set_art (
  org_id uuid not null,
  seat_set_id uuid not null,
  role text not null,
  dir text not null,
  drive_file_id text null,
  image_version integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seat_set_art_pkey primary key (org_id, seat_set_id, role, dir),
  constraint seat_set_art_role_check check (role in ('desk', 'chair')),
  constraint seat_set_art_dir_check check (dir in ('n', 'e', 's', 'w')),
  constraint seat_set_art_image_check check (drive_file_id ~ '^[A-Za-z0-9_-]{10,200}$'),
  constraint seat_set_art_image_version_check check (image_version >= 0),
  constraint seat_set_art_set_fkey foreign key (org_id, seat_set_id)
    references seat_sets (org_id, id) on delete restrict
);
```

- **Why a child table (not 16 columns on `seat_sets`):** `seat_sets` `COLS`, `toDto`, `updateSeatSet`'s
  `RETURNING` and the layout save's `for share` read stay unchanged; the previous image is unaffected (R2).
- **Version never resets:** a removal keeps the row (`drive_file_id = null`, `image_version + 1`), so a re-upload gets a
  new version and an ETag is never reused for different bytes.
- **Indexes:** the PK `(org_id, seat_set_id, role, dir)` serves the per-set and per-org reads. No other index.
- **R6:** `org_id` not null, FK includes `org_id` on both sides, PK starts with `org_id` (schema-check section 2 holds).
- **FK lock:** an insert takes `FOR KEY SHARE` on the parent `seat_sets` row; the writer already holds `FOR SHARE` on
  it, so no new lock and no new ordering (see the deadlock note at `db/migrations/README.md:133-135`).
- `on delete restrict`: sets are never deleted (spec `:645`).
- **Rollback / downgrade:** forward-only. The previous image ignores the table; uploaded set art is simply not shown or
  served. If the feature were withdrawn, a later contract migration drops the table (and the Drive files become
  orphans, as with map item images).
- `pnpm schema:check` section 22: table and columns exist; `role = 'seat'` and `dir = 'x'` refused (23514, by
  constraint name); bad file id refused (23514 `seat_set_art_image_check`); `image_version = -1` refused; duplicate
  `(org, set, role, dir)` refused (23505 `seat_set_art_pkey`); cross-org `seat_set_id` refused (23503
  `seat_set_art_set_fkey`); a previous-image `seat_sets` insert/update (no art) still succeeds.

## API contract
Path params: `id` = canonical uuid (`isCanonicalUuid`), `role` ∈ {`desk`, `chair`}, `dir` ∈ {n, e, s, w} (`artDir`).
A bad param gives 404 before `getPool()`.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PUT | `/api/seat-sets/{id}/art/{role}/{dir}/image` | Body `image/png` bytes, ≤ 64 KB (`MAP_ITEM_LIMITS.imageBytes`) | 200 `SeatSetDto` (with `art`), `Cache-Control: no-store` | 404 `not_found` (bad params, set not in org); 503 `unavailable` (no pool); 422 `image_too_large`, `image_not_png`, PNG codes from `parsePng` (e.g. APNG), `image_bad_size` (all before DB/Drive); 422 `not_allowed` (role not used by the set's mode, or dir not allowed for the role's item; after one read, before Drive); 409 `image_changed` (lost race or the set's mode/item changed during the upload); 502 `drive_error`; 503 `images_unavailable` | Admin (`withAuth` `tier:"admin"`: 401/403 only from the wrapper) |
| DELETE | same | — | 204, `no-store`; idempotent (no image → 204, no audit) | 404, 503 | Admin |
| GET | same | `If-None-Match` optional | 200 PNG bytes; headers `Cache-Control: private, no-cache`, `X-Content-Type-Options: nosniff`, `Vary: IMAGE_VARY`, `ETag`, `Content-Type: image/png`, `Content-Disposition: inline`, `Content-Security-Policy: sandbox`, `Content-Length`; 304 with ETag + cache headers on match (before any Drive call) | 404 (no row / no file / other org), 503, 502 | Any member (`tier:"user"`) |
| GET (changed) | `/api/seat-sets` | — | each set gains `art: {desk: {n,e,s,w: {hasImage, imageVersion}}, chair: {…}}` | unchanged | unchanged |
| POST / PATCH (changed) | `/api/seat-sets`, `/api/seat-sets/{id}` | unchanged | the returned set gains `art` | unchanged | unchanged |

ETag: `"set-<setId>-<role>-<dir>-<version>-<org12>"`, `org12` = first 12 hex chars of sha256(orgId), same as
`mapItemEtag` (`src/server/map-items/image.ts:181-184`). Drive file name: `seatset-<setId>-<role>-<dir>-<uuid>.png`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/seat-sets/art.test.ts › seatSetArtRole accepts desk and chair only` (`"Desk"`, `""`, `"seat"`, `"chair "` → null) | AC 1 path validation |
| `art.test.ts › seatSetImageFits desk: n/s 64×32 to 64×64, e/w 32×64 to 32×96; refuses 63×32, 64×31, 64×65, 32×64 at n` | AC 1 size rule |
| `art.test.ts › seatSetImageFits chair: 32×32 to 32×64 every dir; refuses 33×32, 32×31, 32×65` | AC 1 |
| `art.test.ts › SET_ART_ITEM agrees with the library: every key with seatSetItemOk(role) has that w/h and kind, and both kinds are fixedSize` | the "size depends only on role" invariant |
| `art.test.ts › setArtRoleUsed per mode` (desk_chair: both; desk: desk only; chair: chair only) | mode rule |
| `art.test.ts › setArtDirAllowed: desk.single and chair.office allow n/e/s/w; an unknown key allows nothing; an NS-only item refuses e` | dir rule |
| `art.test.ts › emptySetArt has 8 entries {hasImage:false, imageVersion:0}; setArtFromRows maps rows, keeps the version of a removed image, ignores unknown role/dir` | DTO |
| `art.test.ts › seat_set_art migration sync: role and dir lists equal SEAT_SET_ART_ROLES and MAP_ITEM_DIRS; file-id regex equals the map_items one` | migration ↔ TS drift |
| `src/server/seat-sets/art.test.ts › set: read is a plain select (no lock); the tx is begin → seat_sets … for share → insert into seat_set_art … on conflict … where … is not distinct from … and image_version = … → audit → art reload → commit` | lock order |
| `art.test.ts › set: set not found → 404, no Drive call; role not used → 422 not_allowed, no Drive call; dir not allowed → 422, no Drive call` | R7, AC 1 |
| `art.test.ts › remove: begin → seat_sets … for share → seat_set_art … for no key update → update → audit → commit; no row or null file → no update, no audit` | lock order, idempotent |
| `seat-sets.test.ts › maps a row to the DTO` (updated: `art: emptySetArt()`; a second set with art rows) and `› the art query is "org_id = $1 and seat_set_id = any($2::uuid[])", bound to the scope org; no art query without sets` | DTO, R6 |
| `edit.test.ts › create and patch responses carry art` | DTO |
| `seat-set-art-routes.test.ts › bad id, role or dir gives 404 before the pool` | API |
| `› no pool gives 503 unavailable` | API |
| `› PUT 422: too large (Content-Length and streamed), wrong type, garbage, APNG; the service is not called` | AC 1 |
| `› PUT 422 image_bad_size: desk n 32×32, desk e 64×32, chair s 64×32; the service is not called` | AC 1 (size before DB) |
| `› a valid PNG of exactly 64 KB and the right size reaches the service with the bytes` | AC 1 boundary |
| `› PUT ok gives 200 DTO, no-store; the service gets id, role, dir and bytes` | AC 1 |
| `› PUT and DELETE with a user or manager token give 403 and never call the service; a user may GET` | AC 4, R7 |
| `› service refusals map to their status and code (404, 409 image_changed, 422 not_allowed, 502, 503); DELETE ok gives 204 no-store` | R7 |
| `› GET 200 headers: image/png, nosniff, private no-cache, Vary, ETag, inline, sandbox, length` | AC 2 |
| `› GET 304 keeps the ETag and cache headers, with an empty body` | AC 2 |
| `seat-set-art.db.test.ts › upload creates the row with version 1; DTO art.desk.n {hasImage:true, imageVersion:1}; listSeatSets shows it; audit seat_set.art_set {role, dir, version} with entity_id = set id` | AC 1, 2, 4 |
| `› replace deletes the old file (v2); remove nulls the id, bumps to v3, deletes the file, audits seat_set.art_remove; a second remove writes no audit and makes no Drive call; re-upload gets v4` | AC 1, 4; ETag never reused |
| `› org B gets 404 on PUT, DELETE and GET for org A's set with art; no Drive upload; org A's row unchanged` | R6, AC 2 |
| `› a role the set's mode does not use gives 422 not_allowed and no Drive call (chair on a desk-only set, desk on a chair-only set)` | AC 1 |
| `› two concurrent uploads to one role/dir (first ever, no row yet): one ok, one 409 image_changed, the loser's file deleted` | race on insert |
| `› two concurrent uploads to one role/dir with an existing row: one ok, one 409` | race on update |
| `› uploads to desk n and chair s at once both succeed` | independence |
| `› a mode change (desk_chair → desk, no seats) during a chair upload gives 409 image_changed and no file stored` | re-check under `for share` |
| `› a rename or hide during the upload keeps the image` | CAS guards only what matters |
| `› updateSeatSet waits for an art write holding the set for share, then succeeds` (two clients; art tx paused after the `for share` lock) | lock order |
| `› art is kept when the mode changes (desk_chair → desk → desk_chair, no seats): chair rows survive and reappear in the DTO` | default policy Q2 |
| `› get returns the bytes with ETag "set-<id>-<role>-<dir>-<version>-<org12>"; If-None-Match answers 304 before any Drive call; a hidden set's art is served; a removed image gives 404` | AC 2 |
| `› a refused upload (role not used) writes nothing and makes no Drive call` | R7 |
| `scripts/schema-check.mjs › 22 …` (listed under Data model) | migration |

## Approach
1. **Migration** (High path, R2): write the file above; README entry; schema-check additions. Run `pnpm migrate`,
   `pnpm schema:check`, `pnpm migrate:smoke` locally against `compose.dev.yml` Postgres.
2. **Pure rules** `src/lib/seat-sets/art.ts` + types. R1: lib → lib only (`@/lib/map-items/art`, `library`,
   `@/lib/sprites/types`). Do not import it from `src/lib/sprites/item-art.ts` (that file's import rule, `:6-7`).
3. **Server** `src/server/seat-sets/art.ts` (`import "server-only"` first line; every statement via `orgQuery`, org = `$1`):
   - `setSeatSetImage(db, drive, scope, sub, id, role, dir, bytes)`:
     1. One read-only select (no lock): `select s.mode, s.desk_key, s.chair_key, a.drive_file_id as file,
        coalesce(a.image_version, 0) as version from seat_sets s left join seat_set_art a on a.org_id = s.org_id and
        a.seat_set_id = s.id and a.role = $3 and a.dir = $4 where s.org_id = $1 and s.id = $2`. No row → 404.
     2. `setArtRoleUsed(mode, role)` and `setArtDirAllowed(role key, dir)` → else 422 `not_allowed`. (The only checks
        after a DB read; they need the set row. Drive is still untouched.)
     3. Upload to Drive with no row lock (`useDrive(drive).uploadOrgFile(scope.orgId, …)`); failures via `mapDriveFailure`
        with event `seat_set_image_drive`.
     4. `withTx`: `select mode, desk_key, chair_key from seat_sets where org_id = $1 and id = $2 for share` (lock order
        seat_sets → seat_set_art; blocks a concurrent `updateSeatSet` `for update`, compatible with the layout save's
        `for share` and seats POST's `for key share`). If mode/key changed so the rule now fails, or the row is gone →
        return null (409). Then the compare-and-set upsert:
        `insert into seat_set_art (org_id, seat_set_id, role, dir, drive_file_id, image_version) values ($1, $2, $3, $4, $5, 1)
         on conflict (org_id, seat_set_id, role, dir) do update set drive_file_id = excluded.drive_file_id,
         image_version = seat_set_art.image_version + 1, updated_at = now()
         where seat_set_art.drive_file_id is not distinct from $6 and seat_set_art.image_version = $7
         returning image_version` (no row returned = lost race). `writeAudit` (`seat_set.art_set`, entity `seat_set`,
        entityId = id, meta `{role, dir, version}`), then build the DTO: `select ${COLS} from seat_sets …` + `loadSetArt`.
     5. Error/orphan handling exactly as `map-items/image.ts:116-128` (applied flag; `seat_set_drive_orphan` log with
        `setId` only; discard the new file on a lost race; best-effort delete of the old file after commit).
   - `removeSeatSetImage(...)`: `withTx`: set row `for share` (404 if none) → `select drive_file_id from seat_set_art …
     for no key update` → if a file exists: `update … set drive_file_id = null, image_version = image_version + 1,
     updated_at = now() returning image_version`, audit `seat_set.art_remove` → after commit, best-effort Drive delete.
     No mode/dir check on remove (an Admin can always clear stored art, including art of a role the mode no longer uses).
     Works with Drive off.
   - `getSeatSetImage(...)`: plain select of file/version; null → 404; ETag; `etagMatches` → `not_modified` before
     Drive; `getFile`, `parsePng` structure check (502 on bad bytes), as `map-items/image.ts:187-211`.
4. **DTO**: `loadSetArt` + `setArtFromRows`; list/create/patch attach `art`. `COLS`, `toDto`, `nextSeatSet`,
   `mayBreakSeats` unchanged.
5. **Route** (R7): order per handler = params (404) → `getPool` (503) → [PUT] `readBytes(req, MAP_ITEM_LIMITS.imageBytes,
   "image/png")` (422 `image_too_large`/`image_not_png`) → `parsePng` (422 code) → `seatSetImageFits(role, dir, png)`
   (422 `image_bad_size`) → server call. The handler never returns 401/403; only `withAuth` does, before any side
   effect. Use `IMAGE_VARY` from `@/server/map-items/image` (route files must not name the auth header).
6. **Docs**: lock-order line in `src/server/README.md:11`; comment in `edit.ts:139-143`.
7. **Checks**: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db`
   and `pnpm schema:check` locally (CI runs `test:db`).

Rules: R1 (routes are the only entry into `src/server/**`; lib stays pure), R2 (new forward-only, expand-only file),
R3 (no file ids or bytes in logs; no new env), R6 (`orgQuery` everywhere; other org → 404), R7 (above), R5 (tests
listed), R4 (only the listed files).

**Estimated diff (slice 1):** ~1,000 changed lines — product ~480 (migration 30, README 8, schema-check 70, lib 85,
server art 210, drive-cleanup 15, seat-sets/edit 50, route 95, docs 4), tests ~520 (lib 90, server unit 80, routes 170,
DB 180). About half is tests and the code mirrors the map item image pattern line for line. Above the ~400 guide; see
Split proposal for an optional further cut.

## Specialist input used
- api-platform-engineer R1 Option A (child table): **adopted**, with `role` instead of `slot` and a nullable file id so
  the version never resets.
- api R2 route shape, check order, headers, 404 path checks: **adopted**. Its point that the size check "needs the DB":
  **rejected** — set items have fixed sizes per role (desk 2 × 1 `seat`, chair 1 × 1 `chair`, both `fixedSize`), so the
  size check runs before any DB call, matching the AC literally.
- api R3 ETag with org hash: **adopted** with a `set-` prefix. Image id `set:<id>|<role>|<dir>` for the client: deferred
  to S2/S3.
- api R5 lock order (set `for share` in the CAS tx, art rows `for no key update` on remove, no lock across Drive, no
  `map_items` lock): **adopted**; the extra "guard on desk_key/chair_key" is done by re-checking the rule under the
  `for share` lock instead of guarding on sizes (sizes cannot change).
- api R6 (R6 scoping, 404 for other org), R7 audit actions `seat_set.art_set` / `seat_set.art_remove`, R8, R9 tests,
  R10 sibling cleanup helper: **adopted**.
- api R4 / frontend R2-R3 (map fallback, `placedArtEntries`, layout payload as a separate `seatSetArt` map keyed by set
  id, cache id prefix branching before the device-type fallback, `catalog-images` `setSize`): **deferred to S3**;
  recorded there. Frontend risk "do not put art flags in `SeatShapeRef`" is adopted for S3.
- frontend R1 (art summary in `SeatSetDto`, mirrors `MapItemDto.art`): **adopted** (as optional field, see Assumptions).
- frontend R4-R5 (API client methods, "Art" button and dialog, `Radios` extraction, `checkMapItemImage` reuse, copy in
  `src/ui/copy/mapItems.ts`): **deferred to S2**. Note for S2: use `seatSetImageFits` (role-based) rather than the
  item row's w/h.
- frontend R6 (palette swatch shows set art): **deferred to S3**, default yes (Q3).
- api Open question 6 (where the UI lives): answered — the "Seat sets" section of Map items (`SeatSetsSection.tsx`,
  spec `:641`), in S2.

## Assumptions
- **Defaults applied (for Ming's approval round; answer only to override):**
  - **Q1 Storage:** child table `seat_set_art` (one row per set/role/dir) rather than 16 columns on `seat_sets`.
    Reason: no change to existing set reads, leaner, safest for the previous image.
  - **Q2 Art when a set's mode, desk or chair changes:** art is **kept**, never cleared or refused. Sizes are fixed per
    role, so it always still fits. Art of a role the new mode does not use is kept but not drawn and not shown in the
    dialog; it reappears if the mode changes back; DELETE still clears it. No change to `updateSeatSet` refusals
    (D107 (6) unchanged). Alternative: clear the role's art when its item or the mode changes.
  - **Q3 Editor palette swatch (SIM-108):** shows the set's art with the same fallback (S3).
  - **Q4 Hidden sets:** their art is still served and drawn (spec `:645` "placed seats of a hidden set keep drawing"),
    and an Admin can still edit it.
  - **Q5 Standard (default) set:** may carry art like any set (D107 (6) "art allowed"); a Standard room changes look
    only after an Admin uploads Standard art. Without art, Standard rooms are unchanged.
  - **Q6 PUT response:** the full set DTO with `art` (one step to refresh the UI); DELETE 204 like map item images
    (the UI reloads the list).
  - **Q7 Direction rule:** desk and chair art use the directions their item allows (`artDirAllowed`, the map item rule);
    today both `desk.single` and `chair.office` allow n/e/s/w.
- `SeatSetDto.art` is optional in the TS type: the server always sends it; optional keeps the ~19 existing test
  fixtures and a client talking to a previous-image server valid. S2/S3 treat a missing `art` as "no set art".
- `listSeatSets` reads sets and art in two statements without a shared snapshot; a concurrent upload can at worst show
  a newer art version, which is harmless.
- **Hotspots:** SIM-110 (same batch, planned first) edits `src/lib/sprites/placement.ts` and `placement.test.ts`; this
  slice does **not** touch them (zero overlap). S3 will edit `placement.ts` `addRowItem` / the seat loop
  (`:236-279`, `:357-392`) and should start after SIM-110 merges; expect a simple rebase around SIM-110's `SeatBox`
  change (`:38-45`, `:436-448`). SIM-112 (same batch) edits `src/server/layout/save.ts` and `src/lib/layout-editor/**`;
  this slice touches neither (S3 may touch `layout-editor/palette.ts`). `src/server/README.md:11` may also be edited by
  SIM-112 if it changes the save lock order — trivial merge.
- Migration timestamp `20261203200000` sorts after the latest file (`20261203180000_members_tier.sql`); if another
  batch ticket adds a migration first, renumber before merge.

## Blocking questions
None. (Q1-Q7 under Assumptions have defaults applied and can be overridden in the approval round.)

## Split proposal
SIM-111 is more than one implement/review cycle. Three slices; **this plan covers slice 1 only**.

1. **S1 — Storage + image API + DTO (this plan).** Migration, server set/remove/get, route, `SeatSetDto.art`,
   schema-check, tests. Delivers AC 1 (server), AC 2, AC 4. ~1,000 lines (half tests). If Ming wants smaller PRs:
   S1a = migration + schema-check + DTO read (~300) and S1b = image API (~700).
2. **S2 — Map items UI (SIM-111.2, ui).** `seat-sets-api.ts` `getArtImage/putImage/deleteImage` (mirror
   `map-items-api.ts:78-112`); "Art" button per row in `SeatSetsSection.tsx`; new `SeatSetArtDialog.tsx` with Desk /
   Chair sections for the roles the mode uses, per-direction choose / remove / 1× and 2× preview, size hint from
   `SET_ART_ITEM`; extract `Radios` from `MapItemEditorAppearance.tsx:43-95`; client check via `seatSetImageFits`;
   image cache with a `set:<id>|<role>|<dir>` id; copy in `src/ui/copy/mapItems.ts`. Delivers AC 1 (UI). ~450 lines.
3. **S3 — Map draw fallback (SIM-111.3, lib/ui + layout read).** `LayoutResponse.seatSetArt` (one extra plain select
   in `src/server/layout/layout.ts`, no lock), `map-view.ts` parse; `setImageId/parseSetImageId` (in `item-art.ts` or a
   new import-free `lib/sprites` file); `resolveItemArt` optional set-art step before the item image, guarded by
   `imageFits`; `placement.ts` passes set art for the desk/anchor and the chair (same `parts.spot.dir`);
   `placedArtEntries` adds set entries; `catalog-images.ts` `setSize`, `useCatalogImages`/`useMapItemImages` branch on
   `set:` before the device-type fallback; wiring in `RoomMap`, `CheckinPage`, `LayoutEditor`/`EditorCanvas` (editor
   reads `SeatSetDto.art`); palette swatch (Q3). Tests incl. "Standard / no set art gives the identical draw list".
   Delivers AC 3. ~500 lines. Start after SIM-110 merges.
