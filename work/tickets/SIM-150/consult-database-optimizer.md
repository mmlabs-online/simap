# Consult — database-optimizer (SIM-150)

## Findings

1. **The lock fixes whatever race exists.** `pg_advisory_xact_lock` as the first statement of `seat_sets_seed` serializes concurrent seeds per org. Under READ COMMITTED, plpgsql takes a new snapshot for each statement. The `not exists` check (harden.sql:46) therefore runs after the lock wait, and it sees the winner's committed default. The lock is transaction-scoped and is called from the AFTER INSERT trigger on `members` (seat_sets.sql:49-57). So it is held until the member insert commits, and the loser only proceeds after the winner's Standard row is visible. It does not hold under REPEATABLE READ or SERIALIZABLE, where the snapshot is fixed at the first statement. I found no isolation override: the `set_config` calls in `src/server/devices/bulk.ts:28` only set timeouts.

2. **The audited race (security-review.md:6-11) may not reproduce.** The auditor did not run anything. With `on conflict (org_id) where is_default do nothing`, the loser's speculative-insert pre-check runs against the arbiter (default) index only. It finds the winner's uncommitted default row and waits. Once the winner commits, the loser does nothing. It should never reach `seat_sets_org_name_key`. A 23505 on the name index needs a non-default "Standard" row. That case is covered by the test at seat-sets.db.test.ts:295 and is meant to raise. Run the parallel test against the current function first. If it passes, the lock is cheap hardening, not a fix, and the README wording should say that. If it fails, the lock is the fix.

3. **Lock key collisions: none.** The only other advisory locks are:
   - chat: `pg_advisory_xact_lock(hashtextextended(..., 0))` (chat.ts:91);
   - device import: the same single-bigint form (import-confirm.db.test.ts:284);
   - the migrator: `LOCK_KEY` (db/migrator.js:289).

   The two-int form `(int4, int4)` is a separate keyspace from the single-bigint form, so these cannot collide. A hashtext collision between two orgs only causes harmless extra serialization.

4. **Deadlock risk is low.**
   - A transaction holds at most one `seat_sets_seed` lock per org. Within a transaction the lock is re-entrant.
   - A deadlock needs one transaction to insert members for orgs X then Y while another does Y then X. Sync and invitations work per org, and `map_items_seed` already serializes per org through its catalog `on conflict` insert.
   - The lock is taken before `map_items_seed` and the seat_sets insert. Every path takes it in the same order (members row, then trigger, then lock, then catalogs, then seat_sets), so there is no lock inversion.
   - The other members triggers (device_types, character_options, wardrobe_items) do not take this lock.

5. **Cost.** The lock is one in-memory lock acquisition per member row. A bulk insert of N members for one org re-acquires the same lock N times (cheap) and holds it until commit. This can serialize long import transactions that create members. An optional fast path is `if exists (default) then return; end if;` before the lock, then re-check after it (double-checked). I did not find a reason to add it.

6. **Migration shape.** Add a new file with a timestamp later than 20261208130000. Never edit the applied one (R2).
   - Use `set local lock_timeout = '5s';` as in the other migrations.
   - Use `create or replace function seat_sets_seed(p_org uuid) returns void language plpgsql` with the same signature, so the trigger and the previous image keep working.
   - Make `perform pg_advisory_xact_lock(hashtext('seat_sets_seed'), hashtext(p_org::text));` the first statement, then keep the body unchanged.
   - Do not set a runtime `lock_timeout` inside the function. The wait is bounded by the other member transaction.
   - No pre-check or backfill is needed.

## Recommendations

- **Parallel DB test** in `seat-sets.db.test.ts`, in the "hardening" describe block near line 285. Use `testPool()` and `pool.connect()` for two clients, c1 and c2, and a fresh `newOrg()`.
  - Deterministic version with no sleeps:
    1. c1 runs `begin` and inserts a member. The trigger creates Standard and takes the lock.
    2. c2 runs `begin` and starts the member insert without awaiting it.
    3. Poll `pg_stat_activity` for c2's `pg_backend_pid()` until `wait_event_type = 'Lock'`. This is the barrier. Add a timeout of about 5s.
    4. c1 commits. Await c2's insert, then commit c2.
    5. Assert exactly one default set, 2 members, and no error.
  - Stress version: loop about 20 rounds. Each round uses a fresh org, a start barrier (both clients connected and `begin` done, then `Promise.all` of the two `addMember` calls), and asserts count(default) = 1 and no rejection. Release clients in `finally`.
  - Also check that a pre-existing default (the `seeded()` helper) still makes parallel member inserts a no-op.
- **schema-check.mjs**, after check 30 (around line 2846-2900):
  - Add a check that `select prosrc from pg_proc where proname = 'seat_sets_seed'` contains `pg_advisory_xact_lock`.
  - Add a check that inside a transaction, after `select seat_sets_seed($1)`, `pg_locks` has an advisory row for `pg_backend_pid()` with `objsubid = 2`. Compare `classid` and `objid` as `hashtext(...)::bigint & 4294967295`, because they are unsigned oids and a plain negative int4 will not match.
  - A true concurrent check needs a second client. That is optional, since the DB test covers it.
- Update `db/migrations/README.md:201-203` and add an entry for the new migration. The wording should match what the test shows.

## Risks

- If the parallel test passes without the lock, it is a regression guard, not proof of a fix. State that honestly in the plan.
- Polling `pg_stat_activity` can be flaky if the wait is on the `transactionid` lock instead of the advisory lock. Both appear as `wait_event_type = 'Lock'`, so the barrier still works.
- Lock-held-until-commit adds contention for long member-creating transactions in one org. It is minor.
- Leaking pooled clients if the test throws. Use `finally` with `client.release()`, and roll back first.

## Open questions

- Does the current function actually fail under the parallel test? Run it before applying the migration to decide whether this is a fix or hardening, and change the README wording accordingly.
- Should the double-checked fast path be included? I lean no, for simplicity.
