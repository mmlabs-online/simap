## Attempt 1 — 2026-12-12
Verdict: REWORK

### Checks (run by reviewer)
Evidence: GitHub Actions run 48990277299 on `ticket/SIM-094` (head 4cc4df11). Overall: **failed**.
- `pnpm install --frozen-lockfile` — ok.
- `pnpm typecheck` — ok.
- `pnpm check:layers` — ok.
- `pnpm test` — ok.
- migrate CLI / migrate smoke / schema check — ok.
- `pnpm test:db` — **FAILED**: "Test Files 1 failed | 76 passed (77); Tests 1 failed | 1195 passed (1196)". Failing test:
  `src/server/rooms/import.db.test.ts > room import (DB) > dry run reports code_taken (also a disabled room) and writes nothing`,
  `error: new row for relation "rooms" violates check constraint "rooms_disabled_pair_check"` at `import.db.test.ts:100`.
  The other 8 room import DB tests passed.
- `pnpm format:check` — **not run**: CI skipped it after the failed step; a local run fails for environment reasons
  (`'oxfmt' is not recognized`, node_modules installed from WSL). Must be green in the next CI run.
- `pnpm build` — **not run**: CI skipped it after the failed step. Must be green in the next CI run.
- Mismatch with impl-log: impl-log says test:db "not run, no Postgres" and build "not run"; that is honest, but the
  untested DB test file has a bug (Issue 1).

### Acceptance criteria
- [x] Admin only (incl. the D86 grant); Manager or User get 422 `not_allowed`, nothing written — evidence:
  `src/app/api/rooms/import/import-routes.test.ts` › "User and Manager get 422 not_allowed with no database access and
  the body unread", › "confirm: User and Manager get 422 not_allowed …", › "Admin and the D86 super-admin grant pass
  the gate …", › "confirm: Admin and the D86 grant pass the gate …" (CI `pnpm test` green). Gate is the first statement in
  all three handlers (`route.ts:13`, `dry-run/route.ts:13`, `template/route.ts:10`), `withAuth(..., { tier: "user" })`.
  Note: the plan's `import.db.test.ts › "D86 grant admin imports"` was not written; the gate lives in the route, so the
  route tests are sufficient evidence.
- [ ] A dry run reports every invalid row with its reason and writes nothing — unit evidence green
  (`src/lib/validate/room-import.test.ts` › "every error of a row is reported …", › finalize tests), but the DB evidence
  "dry run reports code_taken … and writes nothing" FAILED in CI, see Issue 1.
- [x] Apply creates all rooms and seats in one transaction or none; an existing room code is a row error — evidence
  (CI test:db, passed): `import.db.test.ts` › "confirm creates every room and seat …", › "a code taken between dry run
  and confirm -> 422 import_invalid …", › "a forced unique violation mid-insert -> 409 room_code_taken, nothing
  written", › "the same code in another org is not taken …", › "import lock held … -> 409 import_busy". The
  existing-code row error at dry run is part of Issue 1.
- [x] Seat codes follow ROO-02/D30; each created room and seat is audited — evidence (CI test:db, passed): › "confirm
  creates every room and seat with codes <CODE>-01..NN and seat_counter = n", › "addSeats on an imported room continues
  at n+1", › "one room.create per room and one seat.create per seat, the room row first". Audit meta matches
  `createRoom` (`src/server/rooms/rooms.ts` `{ code }`) and `addSeats` (`src/server/seats/seats.ts:408`
  `{ code, room, seatSetId }`).

### Issues
#### Issue 1 — 🔴 blocker — failing DB test (CI red)
- **Where**: `src/server/rooms/import.db.test.ts:100`
- **Expected**: the test disables room A2 in a way the schema allows, then asserts the dry run reports `code_taken` for
  A1 and A2 and writes nothing; `pnpm test:db` green.
- **Actual**: `update rooms set disabled_at = now() where id = $1` violates `rooms_disabled_pair_check`
  (`db/migrations/20261201150000_room_disable.sql:5`: `disabled_at` and `disabled_by` are both null or both set), so the
  test throws before the dry run runs. CI run 48990277299 fails at this step, and `format:check` and `build` are skipped.
- **Fix instruction**: set both columns, e.g.
  `await pool.query("update rooms set disabled_at = now(), disabled_by = $2 where id = $1", [id, w.importer]);`
  (`disabled_by` is `text`; room A2 has no seats, so the `rooms_disabled_empty` trigger does not fire). Then get a full
  CI run green (test:db, format:check, build) and record the run id and summary lines in impl-log.md. Production code
  needs no change for this issue.

### Rules (CLAUDE.md)
No violations found.
- R1: routes import server and lib only; `src/server/rooms/import.ts` starts with `import "server-only"`; lib files are
  pure; CI `check:layers` green.
- R6: every query goes through `orgQuery` with `org_id = $1` (facts, advisory lock, three bulk inserts); the cross-org
  test passed.
- R7: the 422 `not_allowed` gate runs before `getPool`, the body and any query; domain refusals are 409/422/503.
- R3: no env added; limits are code constants. R2: no schema change. R4: every changed file is in the plan's file list;
  no High path touched.
- R5: blocked by Issue 1 (checks not green).

### Blockers from review agents
None recorded by the orchestrator at the time of this review.

### Nits (do not block)
- `src/app/api/rooms/import/import-routes.test.ts`: the test named "1,001 rows -> 422 import_too_many_rows; bad
  header …; service not called" mocks the service and does call it; the name describes something the test does not
  check. Rename to "service refusals pass through (import_too_many_rows, import_bad_header, import_too_many_seats)".
- `src/lib/validate/room-import.ts`: in a row with an invalid code, `code_repeated` is not checked (correct), but a row
  whose code is valid and repeated while other fields are also bad reports both; fine, just noting the behavior for the
  page (SIM-094.2).
- Plan's DB test "D86 grant admin imports" was folded into the route tests; acceptable.

### Follow-ups (out of scope)
- `import_no_rows` and `import_busy` copy in `src/ui/copy/api.ts` still mention devices; reword in SIM-094.2 (already in
  plan assumptions and impl-log).
