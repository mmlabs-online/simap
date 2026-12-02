# Review — SIM-087

## Attempt 1 — 2026-12-02
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, "check-layers: 1177 files, no violations".
- `pnpm test` — exit 0, "Test Files 456 passed | 1 skipped (457)", "Tests 4528 passed | 7 skipped (4535)".
- `pnpm build` — exit 0.
- `pnpm migrate:smoke` (local DB) — exit 0, "migrate smoke ok".
- `pnpm migrate` (local DB) — applied `20261201150000_room_disable` (2 ms).
- `pnpm schema:check` (local DB) — exit 0, "schema check ok" (section 17 passes).
- `pnpm test:db` (local DB, run at 2026-12-02 00:00 UTC) — **exit 1**, "Test Files 1 failed | 26 passed (27)",
  "Tests 2 failed | 432 passed (434)". The two failures are in `src/server/rooms/disable.db.test.ts`:
  "impact counts occupied seats, members, placed devices, pending requests, check-ins" (`activeCheckIns` expected 1,
  got 0) and "disable on an occupied room: end state" (`checked_out_by` expected `system`, got null). This does not
  match the green `test:db` run in impl-log, see Issue 1. `manage.db.test.ts` (the flake the implementer saw) passed.

### Acceptance criteria
- [x] 1 Admin only; Manager 422 `not_allowed`; other org 404 — `src/app/api/rooms/route.test.ts` "User 403, Manager 422 not_allowed with no database access"; `disable.db.test.ts` super-admin and other-org cases pass. Routes gate on `atLeast(ctx.tier,"admin")` before any DB access.
- [ ] 2 Impact counts before confirm — the DB test for the counts FAILS at certain hours (Issue 1). UI side OK: `disable-flow.test.ts`, `RoomsView.test.tsx`, `DisableRoomDialog.tsx` loads impact before enabling Confirm.
- [ ] 3 One transaction with all outcomes — the "end state" DB test FAILS at certain hours (Issue 1), so the check-in outcome has no reliable evidence. Code (`src/server/rooms/disable.ts:80-205`) does demote and return devices, end presence via `endPresenceForRoom`, release seats, reject requests with the note, delete chat, set the columns and audit. The rollback test passes.
- [x] 4 Idempotent disable / enable — `disable.test.ts` "already disabled" + DB idempotency case pass.
- [x] 5 User never sees a disabled room — parameterised "User read paths" DB test passes; `listRooms`, `getSeat`, `listRoomSeats`, layout, presence, chat list/read/delete, events (`roomInOrg` with tier), search seats all use `visibleRoomSql` / `findVisibleRoom`. Check-in switcher uses `offeredRooms`.
- [x] 6 Manager+ see "Disabled", read-only — `RoomsView.test.tsx`, `SeatsView.test.tsx`, `seat-actions.test.ts`.
- [~] 7 Write guards 422 `room_disabled` in the tx; race safe — DB guard cases pass for setOccupant, createRequest, approveRequest, placeDevice, checkIn, provider (`skip_room_disabled`), postMessage; races (a)/(b) and disable vs deactivateMember pass; backstop triggers + mapping tested. `moveSeat` guard has no test (Issue 2).
- [x] 8 Admin can still edit fields, seats, layout, delete — DB case "Admin edits a disabled room" passes.
- [x] 9 Dashboard / export omit the room — DB case passes; `dashboard.ts:30-35`, `export.ts:37` use `COUNTED_ROOM_SQL`.
- [x] 10 Re-enable: empty seats, nothing restored, `room.enable` — DB enable case passes.
- [x] 11 R7 / R6 / D36 — routes return only 404/422/503 from the handler; all new queries go through `orgQuery` with `org_id = $1`; new UI strings are in `src/ui/copy/rooms.ts`, `api.ts`, `requests.ts`, `audit.ts`.
- [x] 12 Migration and backstop — migrate:smoke, schema:check section 17 and the backstop DB case pass.

Ming verification after merge (from plan.md, not verified here; carry into the PR):
- On the deployed instance: disable a real occupied room, then check it as a User (room gone, seat gone from My Portal, request shows "Rejected · Room disabled"), as a Manager (marked Disabled) and after re-enable.
- Confirm the migrate container applied `20261201150000_room_disable.sql` with no `lock_timeout` failure.

### Issues
#### Issue 1 — 🔴 blocker — test:db red, depends on the time of day
- **Where**: `src/server/rooms/disable.db.test.ts:66` (the `occupiedRoom()` fixture).
- **Expected**: the fixture's presence row has today's UTC+7 work date (the date `workDateUtc7(new Date())` gives, which `activeWhere` compares against), so the test passes at any hour.
- **Actual**: `(now() at time zone 'UTC+7')::date` uses the POSIX sign rule, so Postgres reads `'UTC+7'` as UTC−7. Checked on the local DB at 00:01 UTC: `(now() at time zone 'UTC+7')::date` = 2026-12-01, while the UTC+7 date is 2026-12-02. The row is not "active" for about 14 hours a day (UTC 17:00–07:00), so the two tests above fail then. CI fails then too.
- **Fix instruction**: pass the work date as a parameter computed in JS: import `workDateUtc7` from `@/lib/presence/work-date` and use `values ($1, $2, $3, $4::date, now(), 'self')` with `workDateUtc7(new Date())`. (Do not swap in `'+07:00'`: it has the same inverted sign. `'Asia/Ho_Chi_Minh'` would work, but the JS helper keeps one definition.) Grep the new test files for any other `at time zone 'UTC+` / `'+07` use and fix those the same way. Re-run `pnpm test:db` and record the real summary.

#### Issue 2 — 🟡 should-fix — `moveSeat` guard has no test (R5, plan AC 7)
- **Where**: `src/server/presence/presence.ts:376-382`; plan "Tests to write" lists `moveSeat` under the write guards.
- **Expected**: a DB case where `moveSeat` in a disabled room returns 422 `room_disabled`.
- **Actual**: not tested. impl-log says the branch can only be reached in a race.
- **Fix instruction**: in `disable.db.test.ts` "write guards", set up an active check-in in the room, then mark the room disabled with raw SQL while the trigger is bypassed for that session. Use the same technique as the existing rollback test (e.g. `set session_replication_role = replica` on a dedicated client, `update rooms set disabled_at = now(), disabled_by = ...`, then reset it). Then call `moveSeat` and assert `{ ok:false, status:422, code:"room_disabled" }`.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` is clean, and the new UI imports only `@/lib/*` and `src/ui/**`. R2: one new forward-only migration that only adds things. R6: every new query is scoped by org. R7: auth codes come only from the wrapper; `not_allowed` / `room_disabled` are 422. R5: blocked by Issue 1 (checks not green).

### Blockers from review agents
None (filled in by the orchestrator if any).

### Nits (do not block)
- `getMyPresence` (`presence.ts:435-446`) still returns a disabled room's id/code in `recent` for a User. The check-in UI drops it (`firstRoom` keeps only seat rooms, and the switcher uses `offeredRooms`), so nothing shows, but the code goes out over the API.
- `work/backlog.md` row changed to IN_PROGRESS on this branch. CLAUDE.md says the board changes only on `main`; the orchestrator should make sure this does not conflict at merge.
- `disable.ts` impact check-in count is computed before devices/presence changes and used for the audit `checkIns`. This is fine and matches plan point 2, but a short comment would help.

### Follow-ups (out of scope)
- A presence unit-test harness (impl-log follow-up).
- Old-pod pending requests created in a disabled room during rollout (plan assumption 10).

## Attempt 2 — 2026-12-02
Verdict: PASS

### Checks (run by reviewer, local DB, 2026-12-02 ~00:05 UTC: inside the UTC 17:00–07:00 window where attempt 1 failed)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, "check-layers: 1177 files, no violations".
- `pnpm test` — exit 0, "Test Files 456 passed | 1 skipped (457)", "Tests 4528 passed | 7 skipped (4535)".
- `pnpm build` — exit 0.
- `pnpm migrate` — exit 0; `pnpm schema:check` — exit 0, "schema check ok".
- `pnpm test:db` — exit 0, "Test Files 27 passed (27)", "Tests 435 passed (435)". Matches impl-log attempt 2.

### Rework issues
- Issue 1 (🔴) — fixed. `src/server/rooms/disable.db.test.ts:65-69` now passes `workDateUtc7(new Date())` as `$4::date`; no other `at time zone 'UTC+` / `'+07` use in the new tests (grep). The two tests that failed at 00:00 UTC in attempt 1 pass at 00:05 UTC.
- Issue 2 (🟡) — fixed. New case `disable.db.test.ts:407-420` "moveSeat is refused with 422 room_disabled" disables the room with the trigger bypassed (`session_replication_role = replica` on a dedicated client, then reset) and asserts `refused`. The guard in `presence.ts:376-382` runs before the seat-ownership check, so the assertion pins the `room_disabled` branch, not a different refusal.

### Acceptance criteria
All 12 criteria from attempt 1 now have evidence: AC 2 and AC 3 (the impact-count and end-state DB tests) pass at the hour they failed before; AC 7 now has the `moveSeat` case as well. The other criteria are unchanged from attempt 1 (commit b6f7ff4 touches only the test file and impl-log).

Ming verification after merge (from plan.md, carry into the PR):
- On the deployed instance: disable a real occupied room, then check it as a User (room gone, seat gone from My Portal, request shows "Rejected · Room disabled"), as a Manager (marked Disabled) and after re-enable.
- Confirm the migrate container applied `20261201150000_room_disable.sql` with no `lock_timeout` failure.

### Scope
The rework diff (b6f7ff4) touches only `src/server/rooms/disable.db.test.ts` and `impl-log.md`, which is within the plan. Commit 880c9d9 only flips the ticket state.

### Rules (CLAUDE.md)
No violations. R5: checks are green and the new guard has a test.

### Nits (do not block)
- The attempt 1 nits still apply: `getMyPresence` `recent` can include a disabled room id/code; the backlog row was edited on the branch; add a comment on the impact/audit `checkIns` count.

### Follow-ups (out of scope)
- Same as attempt 1 (presence unit-test harness; old-pod pending requests during rollout).
