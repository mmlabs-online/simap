## Attempt 1 — 2026-12-09
Verdict: PASS

### Checks (run by reviewer)
Branch `ticket/SIM-147` @ 7ec9b5a7, `DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap`.
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0 / exit 0, "check-layers: 1883 files, no violations".
- `pnpm test` — exit 0, Test Files 742 passed | 1 skipped (743); Tests 7603 passed | 7 skipped.
- `pnpm build` — exit 0.
- `pnpm schema:check` — exit 0, "schema check ok".
- `pnpm test:db` — exit 0, Test Files 59 passed (59), Tests 881 passed (881) (includes the new `src/server/points/auto.db.test.ts`). Matches impl-log.

### Acceptance criteria
- [x] AC1 first check-in before the cutoff pays once; reopen / after cutoff pays nothing; only the work date stored — evidence: hook only in the insert branch `presence.ts:225-232` (`decision === "insert"`; `same` returns at l.204, refusals earlier), provider hook `presence.ts:316-321` (insert-only path, skips return at l.297); `auto.db.test.ts:88` (ref = work date, reason null, actor system, `created_at` = 2026-12-08T17:00Z, earn_month 2026-12-01), `:105` (reopen and same → one row), `:114` (09:00:00 → none; late day reopened → none), `:125` (UTC+7 date edge), `:136` (parallel pair → one row), `:160` (provider `at` default), `:178` (skips, provider then self → one row); unit `src/lib/points/auto.test.ts:18-33` (`beforeCutoff`), `:53-62` (`workDateStartIso`).
- [x] AC2 on-time return pays once per handoff; no expiry / late / take-back / transfer nothing — evidence: `handoffs.ts:620-626` (`isReturnOnTime(h.created_at, p.d.expires_on)`, expiry read under the device lock before `clearDevice`); `auto.db.test.ts:197` (expiry day, confirmed later), `:211` (late, null expiry, take-back, transfer), `:228` (approved extension), `:250` (Manager-started pays holder, Q2 default), `:257` (second confirm 409 `handoff_not_pending`, one row; deactivated holder unpaid), `:274` (deadlock regression); unit `lib/points/auto.test.ts:35-42`.
- [x] AC3 profile complete pays once per OQ-138; removing a part takes nothing back — evidence: definition `server/points/auto.ts:92-96` (`profile_confirmed_at`, `photo_drive_file_id`, `pixel_look_v2`, matches spec l.2723 OQ-138); hooks `members.ts:143` (both update and no-op path), `look.ts:118`, `photo.ts:117` (only after the CAS update applied), route `src/app/api/points/profile-check/route.ts`; `auto.db.test.ts:331`, `:341`, `:365` (no-op save after switch-on, OQ-140), `:377` (`checkOwnProfileComplete` idempotent, unknown sub), `:392` (reset look → still one row); `photo.db.test.ts:300`, `:314`; route test `profile-check/route.test.ts` (204 empty no-store, 503, super-admin 204).
- [x] AC4 nothing while off / rule off / inactive member; no audit, no notification — evidence: `server/points/auto.ts:53-74` (settings + rule + `when` gate, active check `status='active' and left_org_at is null and removal_requested_at is null`, no `writeAudit`/`writeNotifications`/`notifyRoom` anywhere in the helper); `auto.db.test.ts:405-467` (3 hooks × no settings row / enabled false / rule off / left org / removal pending), `:469` (audit and notification shapes identical on vs off, no `points.*` action), `:496` (other org's scope → no row in either org), deactivated holder `:257`; unit `server/points/auto.test.ts` (off / `when` false → no insert; incomplete profile → no settings read).
- [x] AC5 existing responses and status codes unchanged; DB tests cover each hook — evidence: every hook returns nothing to the caller and adds no refusal; `auto.db.test.ts:522` (checkIn, applyProviderCheckIn, confirmHandoff identical on vs off); `setOwnDisplayName` return `toDto(rows[0] ?? row)` (`members.ts:144`) is equivalent to the old two returns; `saveOwnLook` still returns `look` (`look.ts:119`); existing presence/handoffs/members/look/photo DB suites and route tests green unchanged; savepoint resilience `auto.db.test.ts:544`. See Issue 1 for the partial test gap.

Ming verification after merge: none required (plan). Optional once SIM-149 ships the UI: turn points on, check in before the cutoff, see one "Early check-in" row with a date and no time.

### Focus points checked
- Hook on the first-check-in insert branch only (D81): `presence.ts:225`; reopen goes through `writeCheckIn` but `decision === "reopen"` skips the grant. Provider path is insert-only.
- Savepoint isolation: `server/points/auto.ts:23-44` — `savepoint points_auto` → fn → release; on throw, only `isSkippableDbError` (class 23, class 42, 40P01, 55P03, 57014; `lib/points/auto.ts:50-57`) rolls back to the savepoint and returns false; everything else (08xxx, no code, TypeError) is rethrown with no rollback-to-savepoint, so the host `withTx` rolls back. Log line is `{event, source, code, constraint}` only — no member/org id (R3; asserted in `server/points/auto.test.ts` "logs no ids"). `grantProfileCompleteIfMet` calls the unguarded `grantCore`, so there is no nested savepoint of the same name.
- Deadlock fix: `handoffs.ts:591-597` takes the holder `for key share` before `lockPlacement`; order is now member → room → seat → device → handoff → ledger, matching `deactivateMember` (`manage.ts:263` member `for update` first, then rooms/seats/devices, `manage.ts:368`). Key share does not conflict with presence's `for no key update`. Regression test `auto.db.test.ts:274` passes.
- Ledger row last: after `notifyRoom` (presence) and after `writeNotifications` (return), after `writeAudit` (profile hooks); only the final read follows.
- PTS-04 privacy / `createdAt`: `ledger.ts:28-29,49-63` adds `coalesce($9::timestamptz, now())`. The only caller that sets it is `server/points/auto.ts:72`, which derives it from `ref` via `workDateStartIso` only for `checkin_early`; both `checkin_early` callers pass `ref: today = workDateUtc7(now)` computed server-side (`presence.ts:183`, `:261`). The request-driven writers `grants.ts:152` and `reversals.ts:70` build the row from explicit fields and do not pass `createdAt`. So `created_at` cannot be fed from request input (SIM-145 security follow-up 1 still holds). The check-in row carries no arrival time (`created_at` = 00:00 UTC+7 of the work date).
- POST `/api/points/profile-check`: `withAuth` tier user, handler returns only 204 (or 503 with no pool); no 401/403 in the handler (R7); member from verified `sub` + scope org (`server/points/auto.ts:103-113`, R6); discovered automatically by `routes-guarded.test.ts` (`readdirSync`).

### Issues
#### Issue 1 — 🟡 should-fix — test coverage vs plan
- **Where**: `src/server/points/auto.db.test.ts:522`
- **Expected**: plan AC5 row: "DTOs of `checkIn`, `applyProviderCheckIn`, `confirmHandoff`, `setOwnDisplayName`, `saveOwnLook` equal with points on and off".
- **Actual**: the test compares only `checkIn`, `applyProviderCheckIn` and `confirmHandoff`. Code reading shows the two profile returns are unchanged (`members.ts:144`, `look.ts:119`) and the existing members/look suites are green, so AC5 is met; only the named test is narrower than planned.
- **Fix instruction** (next time the file is touched, e.g. SIM-149): in the same `responses unchanged` describe, add a case that runs `setOwnDisplayName` (change and no-op) and `saveOwnLook` in a points-on and a points-off org with a complete profile and compares the normalized results.

### Rules (CLAUDE.md)
No violations found. R1: `lib/points/auto.ts` imports lib only; server files start with `import "server-only"`; route imports server via `@/`; `check:layers` clean. R2: no migration. R3: no config; log has no ids. R4: changed files match the plan's file list (impl-log "Out-of-plan files: None" confirmed by `git diff --stat`); no High path touched. R6: every new query goes through `orgQuery` with `org_id = $1`; no cross-org read; `members.tier` not read (D127). R7: no new 401/403; hooks add no refusal. R5: checks green, new logic has unit and DB tests.

### Blockers from review agents
None reported to the reviewer (the orchestrator copies any 🔴 from `security-review.md`).

### Nits (do not block)
- `auto.db.test.ts:282-284`: the deadlock regression waits a fixed 300 ms for `deactivateMember` to reach its lock wait instead of polling for a second waiter (recorded in impl-log). If the host is slow the test can pass without exercising the race (no false failure). Polling `pg_locks` / `waitForLockWait` for two waiters would make it deterministic.
- `ledger.ts:28-29`: `createdAt` is now a public option of the one ledger writer. Safe today (single caller, server-derived), but a narrower shape (e.g. `workDate?: string` converted inside `insertLedgerRow`, or a unit test asserting only `server/points/auto.ts` passes it) would keep SIM-145 security follow-up 1 robust against future callers.
- `profile-check/route.test.ts`: the plan listed "never 401/403 from the handler"; there is no explicit assertion (the handler has no such path, so this is cosmetic).
- impl-log says "Not committed (per orchestrator)" while the branch carries commit 7ec9b5a7; wording only.

### Follow-ups (out of scope)
- SIM-149: wire the fire-and-forget `POST /api/points/profile-check` on My Portal mount (planned).
- Consider tightening the `insertLedgerRow` `createdAt` surface as in the nit above (SIM-145 security follow-up).
