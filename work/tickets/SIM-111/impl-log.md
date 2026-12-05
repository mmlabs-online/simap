# Impl log — SIM-111 (slice 1 of 3: migration + image API + set DTO)

## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261203200000_seat_set_art.sql` | New table `seat_set_art` (R2, expand-only). Latest on main was `20261203180000_members_tier.sql`, so the timestamp sorts after it. |
| `db/migrations/README.md` | Migration doc entry. |
| `scripts/schema-check.mjs` | "1 later run applies seat_set_art" and new section 22 (role, dir, file id, version, pkey, cross-org FK, previous-image update). |
| `src/lib/seat-sets/types.ts` | `SEAT_SET_ART_ROLES`, art DTO types, optional `SeatSetDto.art`, `SeatSetState` omits `art`. |
| `src/lib/seat-sets/art.ts` | Pure rules: role parse, size fit per role and direction, role-used per mode, dir allowed, empty art, rows to DTO. |
| `src/lib/seat-sets/art.test.ts` | Unit tests for the above, incl. migration sync. |
| `src/server/seat-sets/art.ts` | `setSeatSetImage`, `removeSeatSetImage`, `getSeatSetImage`, `seatSetArtEtag`. |
| `src/server/seat-sets/art.test.ts` | Mocked-db tests: lock order, no Drive call on refusal, 409 on lost race, remove idempotent, ETag/304. |
| `src/server/seat-sets/drive-cleanup.ts` | Best-effort Drive delete, logs `seat_set_drive_orphan` with set id only. |
| `src/server/seat-sets/seat-sets.ts` | `loadSetArt`, `withArt`; `listSeatSets` attaches `art`. |
| `src/server/seat-sets/seat-sets.test.ts` | DTO now has `art`; art query scoping test. |
| `src/server/seat-sets/edit.ts` | create/patch responses carry `art`; lock-order comment. |
| `src/server/seat-sets/edit.test.ts` | "create and patch responses carry art". |
| `src/server/README.md` | Lock-order line for seat set art. |
| `src/app/api/seat-sets/[id]/art/[role]/[dir]/image/route.ts` | PUT/DELETE (admin), GET (user). |
| `src/app/api/seat-sets/seat-set-art-routes.test.ts` | Route tests (404 before pool, 422 before service, 403, headers, 304). |
| `src/server/seat-sets/seat-set-art.db.test.ts` | DB tests: storage, versions, audit, org scoping, races, lock wait, mode change, art kept. |

### Tests added / changed
- `src/lib/seat-sets/art.test.ts` (8 tests per plan)
- `src/server/seat-sets/art.test.ts` (set / lost race / remove / get)
- `src/server/seat-sets/seat-sets.test.ts` (updated DTO; new art query test)
- `src/server/seat-sets/edit.test.ts` (create and patch carry art)
- `src/app/api/seat-sets/seat-set-art-routes.test.ts` (10 tests per plan)
- `src/server/seat-sets/seat-set-art.db.test.ts` (12 tests per plan)
- Existing DB tests with a full set DTO needed no change (all green).

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: ok (next typegen + tsc, no errors)
- check:layers: check-layers: 1348 files, no violations
- test: Test Files 524 passed | 1 skipped (525); Tests 5216 passed | 7 skipped (5223)
- build: ok
- migrate:smoke: migrate smoke ok
- test:db (local DB, DATABASE_URL passed inline only): Test Files 33 passed (33); Tests 534 passed (534)
- schema:check (local DB): schema check ok (0 FAIL, 9 section-22 checks pass)
- The migration was applied only to the local `simap` Postgres via `pnpm migrate` (local service).

### Out-of-plan files
None.

### Deviations from the plan
- `scripts/schema-check.mjs`: `seat_set_art` is NOT added to the `counts()` list of check "5 seed is idempotent", because that check requires every counted table to be non-empty after `seed:dev` (the seed writes no set art). Adding it made the check fail.
- The upsert is written as `insert ... select ... from (select $1::uuid as org_id) o where o.org_id = $1::uuid on conflict ...` (the `createSeatSet` pattern) so `orgQuery`'s `org_id = $1` guard accepts it; behavior is the one in the plan.
- The migration comment and `set local lock_timeout = '5s'` follow the plan; the migrator runs the file in one transaction.

### Follow-ups (noticed, not done)
- S2 (UI) and S3 (map draw fallback) are SIM-111.2 and SIM-111.3.

### Scope self-check
- Could the diff be smaller? No; product code mirrors the map item image pattern, about half is tests.
- Diff size: see `git diff --shortstat` plus new files (about +1,900 lines including tests and docs).
