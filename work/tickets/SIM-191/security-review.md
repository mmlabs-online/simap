# Security review — SIM-191

## Attempt 1

### Security review: SIM-191, attempt 1 (read-only)

**Verdict: no blockers (🔴).** I found nothing that leaks a check-in time or an attendance list, nothing that breaks org scoping (R6), and no auth code returned outside `withAuth` (R7). The migration is a safe expand. The four notes below are all low-risk.

I did not run the checks; I only read the code. The green results come from impl-log.md.

#### Findings by focus area

**R6 org scoping: passes**
- Every new query goes through `orgQuery` with `ctx.scope`:
  - `src/server/points/auto.ts:55-73`: settings read, active-member check, ledger insert.
  - `src/server/points/settings-write.ts:59-88`: upsert, `for update` read, update, audit.
  - `src/server/presence/presence.ts:226`, `:317`: the grant uses the same `c` and `scope` as the check-in transaction.
- The member id comes from `lockOwnMember` (self) or from the provider lookup scoped to the org. It never comes from the request.
- `auto.db.test.ts:331` (case i) checks that org B does not read org A's settings.

**R7 auth codes: passes**
- Neither settings route file changed. 400, 422 and 503 come after `withAuth`, and none of them is a 401 or 403.
- `grantAuto` returns a boolean and never an HTTP code. It runs after the presence write inside a savepoint, and its result is ignored (`presence.ts:225-233`, `:317-328`).

**Settings PUT (14 or 16 keys): passes**
- `src/lib/validate/points.ts:68`: the body must match the full 16-key set or the 14-key legacy set exactly. A body with only one of the two new keys, any extra key, or a `__proto__` key changes the key count and gets 400.
- Every present key is type-checked (`:69-73`). `checkinPoints` is range-checked through `POINTS_VALUE_KEYS` (`:46-47`, `:76-81`).
- The output object copies only whitelisted keys that are present (`:93-94`). An absent key never arrives as `undefined`, so it cannot override a stored value.
- `src/server/points/settings-write.ts:71`: `{ ...old, ...put }` is merged after the `for update` read. A 14-key client therefore keeps the stored `checkin_on` / `checkin_points`, and the client cannot reset them. The audit diff records only real changes.
- The DB enforces the range as well (`points_settings_checkin_points_check`).

**No check-in time or attendance list: passes**
- `created_at` is set to the work-date start for both check-in sources (`src/server/points/auto.ts:73`, using `workDateStartIso(g.ref)`). The test at `auto.db.test.ts:224`, `:236-238` confirms it.
- History returns no time for `checkin` rows:
  - `src/server/points/history.ts:28-33` returns `work_date` and a null `created_at` for `checkin` / `checkin_early`, and never selects `ref`.
  - `src/lib/points/history.ts:51-59` forces `createdAt: null` even if a value is passed in.
  - The SQL `IN` list is built from a constant, not from input.
- History order and cursors cannot reveal arrival time: rows sort by `created_at` (the day start) and then by a random v4 `id` (`gen_random_uuid`, points_ledger migration line 13).
- Logs: `points_auto_failed` contains only source, code and constraint (`auto.ts:35-42`).
- Audit: there is no ledger audit for auto rows. The settings audit holds only rule values. The `presence.check_in` audit is unchanged from before this ticket.
- Who can see the rows:
  - Managers see none: `listGrantedBy` filters to `grant`/`mission` (`history.ts:215`).
  - Admins see them only in one member's history (`admin/points/members/[id]/history`, admin tier). This matches OQ-193 / D181, which accepted it.
  - The public settings now include `checkinOn` / `checkinPoints`. Those are rule values, not attendance data.

**Migration safety: passes**
- `db/migrations/20261211110000_points_checkin_rule.sql:10` sets `set local lock_timeout`. This takes effect because `db/migrator.js:265` runs each file inside its own `begin`.
- `:12-14`: the source check is replaced under the same name with a strict superset of the 8 original values plus `checkin`, so existing rows cannot fail it.
- `:16-19`: `add column ... not null default <constant>` changes only metadata. The new range check applies to the defaults, which pass.

**Idempotency of the two ledger rows: passes**
- Both are keyed `(org, member, source, ref = work date)`. The writes use `on conflict do nothing` (`ledger.ts:52`), so `checkin` and `checkin_early` are separate keys and a repeat of either is a no-op.
- The self path pays only when `decision === "insert"`, so a reopen, a repeat check-in or a move never pays. The provider path pays only on `insert`, and `when: workDateUtc7(at) === today` stops back-fill.
- Each grant has its own savepoint (the same name is reused only after `release`), so a failure in one grant does not drop the other.
- Tests (c), (d), (g) and (h) cover this.

#### Notes and should-fix items

1. 💭 **Possible deadlock while the migration runs (low risk).** `db/migrations/20261211110000_points_checkin_rule.sql:12-18`
   - Risk: the migration locks `points_ledger` exclusively and then `points_settings`. A check-in transaction holds a read lock on `points_settings` (from `readPointsSettings`) and then needs `points_ledger`. If the two overlap, Postgres aborts one of them.
   - If the migration is aborted, the deploy fails and can be retried.
   - If the check-in's grant is aborted, error 40P01 is swallowed as skippable (`lib/points/auto.ts:61`). The check-in commits, but that day's `checkin_early` points are lost silently. The new rule is off by default, so only the early points are at risk.
   - Fix (optional): run the `points_settings` changes before the `points_ledger` constraint swap, or accept the risk given the very small window. No blocker.
2. 💭 **The admin settings page can still overwrite another admin's change.** The current page round-trips the hidden `checkinOn` / `checkinPoints` values in its 16-key PUT. A tab loaded before another admin turned the rule on will turn it off again when saved.
   - This is the same last-write-wins behaviour every settings key already has, and the change is visible in the audit.
   - Follow-up for SIM-192: send only the keys that changed, or add an `updatedAt` precondition.
3. 💭 **Deploy order.** If the new image starts before the migration has run, `readPointsSettings` selects `checkin_on`, which does not exist yet (42703).
   - The settings GET and PUT then return 500. The auto grants swallow the error (class 42 counts as skippable), so check-ins still commit but pay nothing.
   - This is standard migrate-then-deploy behaviour and is not new in kind. I mention it because it affects every points read.
4. 💭 **Stale browser tabs after deploy.** The old client's `points-api.ts` validates the GET body strictly. A tab left open across the deploy will reject the new 16-key body until it reloads.
   - This does not affect security, and the plan already describes it (`points-api.ts` change). No action needed.

#### Follow-ups (outside this ticket)
- SIM-192: settings UI. Send partial updates or check `updatedAt` (note 2).
- Optional: one schema/DB test that turns a `checkin` row into a history row through `readHistoryEntry`, the single-entry path used in reversal responses. The code already returns no time on that path, but only own history has a test.
