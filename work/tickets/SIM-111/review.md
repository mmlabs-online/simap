# Review — SIM-111 (slice 1 of 3: migration + image API + set DTO art)

## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all files formatted.
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, no violations.
- `pnpm test` — exit 0; Test Files 524 passed | 1 skipped (525); Tests 5216 passed | 7 skipped (5223). Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm migrate:smoke` (needs `DATABASE_URL`; local only, passed inline) — exit 0, "migrate smoke ok".
- `pnpm migrate` (local `simap` DB only) — "up to date" (the migration was already applied locally by the implementer).
- `pnpm schema:check` (local DB) — exit 0, "schema check ok"; "1 later run applies seat_set_art" and all 8 section-22 checks pass (role, dir, file id, version, pkey, cross-org FK, previous-image update, columns).
- `pnpm test:db` (local DB) — exit 0; Test Files 33 passed (33); Tests 534 passed (534). Matches impl-log.

### Acceptance criteria
This slice covers AC 1 (server), AC 2 and AC 4; AC 3 and the UI part of AC 1 are slices SIM-111.2 / SIM-111.3, as the approved plan says.
- [x] AC 1 (server): upload/remove per role and direction; size, format and 64 KB checked before any DB or Drive call — evidence: `route.ts:39-46` runs `readBytes` → `parsePng` → `seatSetImageFits` before `setSeatSetImage`; `seat-set-art-routes.test.ts › PUT 422: too large (Content-Length and streamed), wrong type, garbage, APNG; the service is not called`, `› PUT 422 image_bad_size …; the service is not called` (both also assert `getDrive` not called), `› a valid PNG of exactly 64 KB …` (65536 bytes accepted); `src/lib/seat-sets/art.test.ts` size rules per role/dir; DB `seat-set-art.db.test.ts › upload creates the row with version 1 …`, `› replace … remove … re-upload gets v4`, `› a role the set's mode does not use gives 422 not_allowed and no Drive call`. All green.
- [x] AC 2: stored and served like map item images (org-scoped, bearer, ETag, `private, no-cache`) — evidence: GET is `withAuth({tier:"user"})` (`route.ts:76-107`); `› GET 200 headers …`, `› GET 304 keeps the ETag and cache headers`; DB `› org B gets 404 on PUT, DELETE and GET …` (no Drive calls), `› get returns the bytes with the ETag; If-None-Match answers 304 before any Drive call …`. Drive upload is `uploadOrgFile(scope.orgId, …)` with a server-chosen name (`art.ts:79-83`).
- [ ] AC 3: map drawing fallback — not in this slice (SIM-111.3), per the approved plan.
- [x] AC 4: audited; non-Admins get 403 from the wrapper — evidence: `art_set` / `art_remove` audits in DB tests (entity_id = set id; a second remove writes no audit); `› PUT and DELETE with a user or manager token give 403 and never call the service`; `› service refusals map to … (404, 409, 422, 502, 503)`, never 401/403.
- [x] Standard room unchanged — no draw code touched (`git diff` has no `src/ui`, `src/lib/sprites`, `src/server/layout`, `src/server/map-items` changes); the existing map/placement tests are green.

Points the orchestrator asked about:
- **R2 expand-only:** the migration only creates `seat_set_art` (`20261203200000_seat_set_art.sql`); no existing table, column or constraint changes. The previous image never reads the table. Its only interaction is the FK to `seat_sets (org_id, id)` with `on delete restrict`. No code deletes from `seat_sets` (grep), and art inserts take `FOR KEY SHARE` on the parent, which does not conflict with the previous image's `for update`/`for share` reads beyond a normal wait. The migration takes a brief SHARE ROW EXCLUSIVE lock on `seat_sets` to add the FK, bounded by `lock_timeout = '5s'`. Schema-check "previous-image seat_sets update still succeeds" passes. The timestamp sorts after `20261203180000_members_tier.sql`.
- **Check order:** params (404) → `getPool` (503, no query) → body size and type → PNG parse (incl. APNG) → size by role/dir → service. The size check needs no DB because a set's desk and chair are fixed-size library kinds; the `SET_ART_ITEM agrees with the library …` unit test pins this.
- **ETag/version never reused:** a removal keeps the row and bumps the version (`art.ts:174-178`). An upload is a compare-and-set on `(drive_file_id, image_version)` that increments the version (`art.ts:101-110`). The table has no delete path and the FK blocks set deletion. The ETag includes the set id, role, dir, version and an org hash. The DB test shows v1→v2→v3 (remove)→v4 (re-upload). A first-upload race loses on the CAS (`version = 0` vs the inserted 1) → 409, and the loser's file is discarded (tested).
- **Deviation 1, `seat_set_art` left out of schema-check `counts()`:** accepted. That check requires every counted table to be non-empty after `seed:dev`, and the seed writes no set art. Adding the table would need seed changes, which are out of plan. Section 22 covers the table's constraints.
- **Deviation 2, `insert … select … from (select $1::uuid as org_id) o where o.org_id = $1::uuid`:** accepted. It is the existing `createSeatSet` pattern (`edit.ts:117-118`) and satisfies `orgQuery`'s text guard. `org_id` is still bound only from `scope.orgId`, and the composite FK refuses a cross-org set. Behaviour matches the plan.
- **Slices 2/3 not started:** confirmed. There are no UI, sprite, layout or map-items changes and no API client changes.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` is clean, `src/server/seat-sets/*.ts` start with `import "server-only"`, and lib `art.ts` imports lib only. R2 and R6: see above; every statement goes through `orgQuery`, and the join in `selectImage` matches `a.org_id = s.org_id`. R7: 401/403 come only from `withAuth`, and refusals are 404/409/422/502/503. R3: orphan logs carry the set id only, with no file id or bytes, and there is no new env. R4: the changed files equal the plan's list (the bookkeeping files are the orchestrator's). R5: green, with new logic tested at unit, route, mocked-db and DB level.

### Blockers from review agents
None. `security-review.md` attempt 1 is PASS with no 🔴 or 🟡 findings.

### Nits (do not block)
- `loadSetArt` (`src/server/seat-sets/seat-sets.ts`) builds each set's row list by spreading the array on every row (quadratic per set). This is harmless at ≤ 8 rows per set. `push` would be simpler.
- `pnpm migrate:smoke` needs `DATABASE_URL` but is listed in CLAUDE.md beside the DB-free commands. Consider noting that next to it (docs only, not this ticket).

### Follow-ups (out of scope)
- SIM-111.2 (Map items UI) and SIM-111.3 (map draw fallback), as planned.

### Ming verification after merge
- After deploy, `20261203200000_seat_set_art.sql` applies cleanly (expand-only; nothing visible changes).
- Optional, against real Google Drive: as an Admin, `PUT /api/seat-sets/<Standard id>/art/desk/s/image` with a 64 × 32 PNG, then `GET` it, then `DELETE` it.
