# Review — SIM-098

## Attempt 1 — 2026-12-16
Verdict: PASS

Reviewed `git diff origin/main...HEAD` at f70973d8 (branch `ticket/SIM-098`).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0 (route types generated, tsc clean).
- `pnpm check:layers` — exit 0, "check-layers: 2332 files, no violations".
- `pnpm test` — exit 0, 918 files passed / 1 skipped, 9548 tests passed / 7 skipped. (A first run logged
  exit 1, but its log had been overwritten by a concurrent run of another worktree (`wt-SIM-119.7c`) that shared the
  scratch path. A clean rerun into a unique path was green.)
- `pnpm build` — exit 0.
- `pnpm schema:check` (local DB) — exit 0, "schema check ok".
- `pnpm test:db src/server/dashboard` (local DB) — exit 0, 2 files, 18 tests passed. This matches impl-log.
- `pnpm migrate` not run (as instructed; there is no migration in this ticket).

### Acceptance criteria
- [x] AC1: the seeded audit history gives the expected total/assigned per day, org-wide and per room. Evidence:
  `src/server/dashboard/seat-history.db.test.ts:64-103` (org, room A, room B, and 30/90/365) and
  `src/lib/dashboard/seat-history.test.ts:64` (create/assign/replace/unassign/release).
- [x] Forward replay from an empty state: `src/lib/dashboard/seat-history.ts:122-124` (empty maps) and
  `:190-197` (one pointer over the sorted rows from the first row). Rows before `from` carry into the first day
  (unit test `:316`).
- [x] Idempotent handlers: `seat-history.ts:134-188`. seat.create adds a seat only if absent (`:160`).
  Unassign/release on an unknown seat does nothing (`:171-172`). Delete uses `Map.delete` (`:176`). room.delete
  and member.deactivate are set operations (`:152-158`, `:178-179`).
- [x] Action rank for ties: `ACTION_RANK` at `seat-history.ts:66-79` matches plan Approach 1. The sort is
  `(atUs, rank, id)` at `:105-110`. Tests: unit `:216` (4 id orders) and DB `seat-history.db.test.ts:131-153`
  (explicit ids ascending vs descending, same `created_at`).
- [x] Fallbacks for history before SIM-120: a bare `room.delete` removes that room's seats (`:153`), and
  `member.deactivate {released}` empties that member's seats (`:178-179`). The SQL maps `released` with
  `= 'true'`, so a missing value is false. Tests: unit `:100` and `:122`.
- [x] Room resolution: `meta.roomId`, then live `seats.room_id`, then `codeToRoom` at that time, then null
  (`:131-132`). Renames move `codeToRoom` (`:144-150`). A deleted room's code is freed only if it still points at
  that room (`:156`), so a reused code maps to the new room. Tests: unit `:176` and `:193`. I checked the writers: the only
  `room.update` writer (`src/server/rooms/rooms.ts:204-212`) sets `from`/`to` only on a code change, and no path moves a
  seat between rooms (grep of `update seats` in `src/server`).
- [x] Disabled rooms: the org count skips seats of disabled rooms (`:225`). Room scope returns `0/0` with
  `disabled: true` (`:207-210`), and enable restores the counts. Tests: unit `:137` and `:165`; DB `:155-183`
  (real `disableRoom`/`enableRoom`).
- [x] End-of-UTC+7-day sampling with today as of now: `limitUs = endOfWorkDate(day) * 1000`, and `Infinity` on the
  last day (`:196`). `to = workDateUtc7(now)` (`:112`). Tests: unit `:247` and `:258`; DB boundary `:105-117`
  (`16:59:59.999Z` vs `17:00:00Z`).
- [x] Null before firstDataDay and before the room existed: `seat-history.ts:199-205`. `firstDataDay` comes from
  `min(created_at)` over all of the org's audit rows (server `FIRST_SQL`, line 77). Tests: unit `:270` and `:284`;
  DB `:119-129`.
- [x] Dense array with length === range: the loop runs `range` times from `from = to − (range−1)` (`:113`,
  `:192`). Tests: unit `:298` (30/90/365, month and year boundaries) and DB `:79`, `:98`, `:102`.
- [x] The DTO matches the plan exactly: `src/lib/dashboard/seat-history.ts:3-26` is identical to plan.md "Final DTO".
  The key test is at unit `:326`, which also checks that no member ids appear.
- [x] SQL (R6): every org query goes through `orgQuery` in `src/server/dashboard/seat-history.ts:67, 77, 78, 82, 83`.
  The only plain `c.query` calls are `set transaction` (`:61`) and `set_config` (`:62`), which read no org data.
- [x] One read-only repeatable-read transaction with a transaction-local `statement_timeout` (5 s, `:14`, `:61-64`).
  57014 maps to 503 `unavailable` (`:107`). Tests: server unit `seat-history.test.ts:28`, `:40`; DB spy
  `seat-history.db.test.ts:291-310`.
- [x] No presence tables, `::date`, `at time zone` or `date_trunc`: grep of the server file finds only the word
  "presence" in the doc comment at `:52`. The DB spy at `:309` asserts this on the executed SQL text.
- [x] Route: `withAuth(..., { tier: "manager" })` (`src/app/api/dashboard/seat-history/route.ts:19`). The tier check runs
  inside the wrapper before the handler (`src/server/http/with-auth.ts:81`), so a User gets 403 before
  `getPool`/`getSeatHistory` (route test `:51`). Responses set `no-store` (`:17`) and `force-dynamic` (`:7`). A bad
  query gets 400 (`:12`; route test `:71`; validator tests). Another org's room gets 404 (DB `:285-288`; route test `:79`).
- [x] Invariant against live counts: DB `:185-269` drives createRoom, confirmRoomImport, addSeats, setOccupant
  (assign/replace/unassign), releaseSeat, deleteSeat, forced deleteRoom, disableRoom and deactivateMember with
  release. It then checks that today's point equals `getDashboard().totals` and each live room's counts, including the
  disabled room.
- [x] R6 second org: DB `:271-289` puts the same seat uuid in both orgs and other-org rows before org 1's first row.
  Org 1's firstDataDay and counts do not change.
- [x] Ming verification after merge (not mine to verify; carry to the PR): optional. As a Manager on production, call
  `GET /api/dashboard/seat-history?range=365` and confirm that today's point matches the Dashboard totals.

### Issues
None.

### Scope
Every changed file is in the plan's file list. The only other change is the ticket.md claim/state/notes edit, which is
normal loop bookkeeping. No High path was touched, and there is no migration (R2 does not apply).

### Rules (CLAUDE.md)
No violations found.
- R1: lib imports lib only (`@/lib/presence/work-date` is a pure date helper and reads no data). The server file starts with
  `import "server-only"`. The route imports server and lib. `check:layers` is clean.
- R3: no new env.
- R5: new logic has unit, route, server and DB tests.
- R6: see above.
- R7: no 401/403 in the handler, and the route has no side effects.

### Blockers from review agents
None.

### Nits (do not block)
- `src/lib/dashboard/seat-history.ts:1` imports the UTC+7 helpers from `@/lib/presence/work-date`. This was planned and
  reads no data. But the module path suggests presence, and a reader checking D78 may stop on it. A neutral
  `lib/time/utc7` home would read better (follow-up refactor, not this ticket).
- The `room.create` handler (`seat-history.ts:140`) resets `disabled: false` instead of keeping an existing entry. No real
  sequence triggers this (no room.disable can come before its room.create), but `room(id)` plus a code set would be
  strictly idempotent.
- The DB tie test (`seat-history.db.test.ts:131`) uses separate inserts with an explicit shared `created_at`, not a
  real single transaction. The two are equivalent for the replay.
- The invariant test does not drive the request-approve path (`requests.ts`). That path uses the same `writeOccupant`,
  so the coverage is indirect.
- The perf test logs EXPLAIN but asserts nothing on the plan, as planned. The numbers are recorded in impl-log.

### Follow-ups (out of scope)
- Spec DSH-03 (`docs/spec-v1.md:1210-1214`) and D124 name "layout save and AI generation" as paths that create seats.
  They create none. The spec text should be amended. This was already listed by the planner.
- Assumption 3: `created_at` is the transaction start time (`now()`), so two concurrent seat writes can replay out of
  commit order until the seat's next change. A `clock_timestamp()` change for seat audit rows would close this.
- Optional: `roomId` in `seat.create` / deleteSeat `seat.delete` meta; a partial audit index if EXPLAIN degrades; a
  per-org memo.
