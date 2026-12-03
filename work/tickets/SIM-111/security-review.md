# Security review — SIM-111

## Attempt 1

Agent: security-ai-generated-code-auditor.

## Security review: SIM-111 slice 1 (attempt 1)

**Verdict: PASS.** I found no blockers and nothing that needs fixing before merge. I read the code only and did not run any checks. The impl-log at /home/user/simap/work/tickets/SIM-111/impl-log.md:39-43 reports `test`, `test:db` and `schema:check` as green.

### 🔴 Blockers
None.

### 🟡 Should-fix
None.

### 🟢 Notes (what I checked and why it holds)

**R6 org scoping**
- Every statement in /home/user/simap/src/server/seat-sets/art.ts goes through `orgQuery`, which requires `org_id = $1` and always binds `scope.orgId` from the verified token. This covers:
  - the pre-read (:50-53)
  - the `for share` lock (:96)
  - the upsert (:103-108)
  - the DTO reload (:123)
  - the remove path (:160, :167-168, :176-177)
  - GET (:219-220)
- `loadSetArt` (/home/user/simap/src/server/seat-sets/seat-sets.ts:46-47) is scoped the same way.
- The insert's `select ... from (select $1::uuid as org_id) o where o.org_id = $1::uuid` form is there to satisfy the `orgQuery` guard. It is the same pattern `createSeatSet` already uses (edit.ts:117-118).
- Another org's set id gives 404 on PUT, DELETE and GET, with no Drive call. PUT stops at the pre-read (:74), DELETE at the lock read (:163) and GET because it finds no row (:224). The DB test at seat-set-art.db.test.ts:178-191 proves this, including `d.calls == []`.
- The Drive upload uses `uploadOrgFile(scope.orgId, …)` (:79). The file id GET reads comes only from an org-scoped row.
- The ETag includes a sha256 org hash (:202) and does not expose the org id.

**Migration** (/home/user/simap/db/migrations/20261203200000_seat_set_art.sql)
- Expand-only: it creates a new table and changes nothing that exists.
- The PK starts with `org_id`.
- The composite FK `(org_id, seat_set_id) → seat_sets (org_id, id)` points at `seat_sets_org_id_key`, defined in 20261203120000_seat_sets.sql:17, so a reference can never cross orgs.
- The file-id regex check (:18) allows NULL as intended, for removed images.
- `image_version >= 0` (:19); role and dir lists are checked.
- `lock_timeout 5s` limits how long the FK creation's SHARE ROW EXCLUSIVE lock on `seat_sets` can wait.

**Authorization tiers and R7** (/home/user/simap/src/app/api/seat-sets/[id]/art/[role]/[dir]/image/route.ts)
- PUT and DELETE use `tier:"admin"` (:60, :73); GET uses `tier:"user"` (:107).
- The handlers never return 401 or 403. The service refusal types allow only 404, 409, 422, 502 and 503 (image-flow.ts:11 plus `not_allowed` at art.ts:26).
- The 403 path is tested in routes.test.ts:188.

**Input validation order on PUT**
- The order is: params (canonical uuid, role allow-list, `artDir` allow-list) give 404 → pool gives 503 → `readBytes` with the 64 KB cap and the `image/png` content type → `parsePng` (APNG refused) → `seatSetImageFits(role, dir)`. All of this runs before any DB or Drive call (:35-46).
- Checking the size with no DB read is sound: the set's items are fixed size per role (lib/seat-sets/art.ts:16-36).
- The role-used and direction-allowed rules run after one read but before Drive (art.ts:75).
- `seatSetArtRole` and `artDir` use `Array.includes` allow-lists, so there is no prototype-key risk.

**GET response headers**
- GET sends exactly the same headers as the map-item route: `private, no-cache`, `nosniff`, `Vary: Authorization` (through `IMAGE_VARY`, so the route file never names the auth header), ETag, `Content-Type: image/png`, `Content-Disposition: inline`, `Content-Security-Policy: sandbox` and `Content-Length` (route :17-21, :95-105).
- A 304 keeps the ETag and cache headers and is returned before any Drive call (art.ts:226).
- Bytes coming back from Drive are re-parsed; invalid ones give 502, and the log line carries no file id (:229-231).

**ETag and version reuse**
- A row is never deleted: FK `on delete restrict`, sets are never deleted, and remove nulls the file and bumps the version (art.ts:176).
- An insert starts at version 1 only when no row exists. Every later change does `image_version + 1`.
- So `(org, set, role, dir, version)` never points to two different byte sets. The DB test at :157 covers v1 to v4.

**Compare-and-set race handling**
- The upsert's `on conflict ... where drive_file_id is not distinct from $6 and image_version = $7` covers both cases:
  - first insert vs. first insert: the loser sees a non-null file, so no row is returned and the result is 409;
  - update vs. update.
- Changing the mode or item during the upload is caught by re-checking the rule under the `for share` lock (:99).
- The `applied` flag is set before the audit write. If the audit or COMMIT fails after that, the new file is kept and logged; otherwise it is discarded (:128-133).
- The orphan logs (`seat_set_drive_orphan`, drive-cleanup.ts:16 and art.ts:130) carry `setId` only, never a file id (R3).
- `mapDriveFailure` logs only the event, operation and code.

**Audit rows**
- `seat_set.art_set` and `seat_set.art_remove` are written with `entityId = set id` and meta `{role, dir, version}`: no file ids, no bytes.
- A remove when no file exists writes no audit row (:172).

**Lock order**
- The art writer takes `seat_sets` `for share` (:96 and :160), then the `seat_set_art` row (the upsert's row lock, or `for no key update` on remove). It never takes `seat_sets` `for update`, and it holds no lock during the Drive upload (the upload at :79 comes before `withTx` at :92).
- `updateSeatSet` (edit.ts:157) takes `for update` on the set and only reads art without a lock (:168, :192). It waits for an art writer and cannot form a cycle. The DB test at :261 covers this.
- The layout save (save.ts:101, `for share of ss`) is compatible with it and never touches art.
- The seats POST (seats.ts:379, `for key share`) is compatible with it.
- The FK check's `KEY SHARE` is already covered by the writer's `FOR SHARE`.

**Accepted behaviour (by design, harmless)**
- DELETE does no mode or direction check, so an Admin can always clear stored art.
- GET serves stored art for a role the set's mode no longer uses. This is same-org data, the plan's default Q2.
- Right after a replace, a GET that already read the old file id can briefly get 502. The map-item flow behaves the same way.

### Follow-ups (out of scope)
- In S2 and S3, the client cache key for set art (`set:<id>|<role>|<dir>`) should include the ETag or version so a replaced image is not served stale. The server side is already correct.
- In S3, the layout read of `seat_set_art` must also be scoped with `orgQuery` (`org_id = $1`) and take no lock, as the plan says.
