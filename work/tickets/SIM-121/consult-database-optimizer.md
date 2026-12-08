# Consult — database-optimizer (SIM-121, 2026-12-08)

**Findings** (read: SIM-121 ticket, `db/migrations/20261203120000_seat_sets.sql`, grep of schema-check, DB tests, README)
- Current seed (lines 39-46): `insert ... 'Standard' ... is_default true on conflict do nothing`. There is no conflict target, so it swallows two different unique violations: `seat_sets_org_default_key` (org already has a default, which is fine) and `seat_sets_org_name_key` (`org_id, device_type_key(name)`, a non-default "Standard" exists). The second case silently leaves the org with no default. This is the bug behind AC3.
- The members insert trigger (`members_seed_seat_sets_trg`, after insert for each row) calls the seed on every member insert. The backfill at the end of that migration calls it too. The seed is therefore hot and must stay idempotent.
- No app code deletes seat sets, and there is no API to change the default. `seats.seat_set_id` is an FK with `on delete restrict`, so seats already block deletes of used sets. The gap is an unused default set, or a direct SQL change.
- `seat_sets` has no FK to an orgs table. I found no org-purge path in `src/server`, `scripts` or `db`. The only `drop database` calls are in `scripts/migrate-smoke.mjs` and `scripts/schema-check.mjs`, which drop whole throwaway DBs, so a delete trigger doesn't affect them. I did not check whether the DB tests delete seat sets for cleanup (my grep for `delete from seat_sets` found nothing in src, scripts or db).
- The existing schema-check section around `scripts/schema-check.mjs` lines 1787-1860 (default set per org, second default refused) is the place to add the new checks. DB tests are in `src/server/seat-sets/seat-sets.db.test.ts` (calls `seat_sets_seed` at line 72). `src/server/layout/layout.db.test.ts:1251` also calls the seed.

**Recommendations**
1. New migration `db/migrations/<ts>_seat_sets_harden.sql`. It must be forward-only, start with `set local lock_timeout`, and use `create or replace function`, with no table rewrite.
2. Guard trigger `seat_sets_guard_default_trg`, `before delete or update of is_default on seat_sets`, for each row:
   - On delete, raise if `old.is_default`.
   - On update, raise if `old.is_default and not new.is_default`.
   - Use a distinct SQLSTATE, as the audit_log guard does (55000), so schema-check can use `refused(..., "55000")`. Give the message the constraint name.
   - Cover `truncate` with a statement-level trigger only if you want parity with audit_log. It is optional.
3. Rewrite `seat_sets_seed(p_org)`:
   - Keep `perform map_items_seed(p_org)`.
   - Insert Standard only `where not exists (select 1 from seat_sets where org_id = p_org and is_default)`.
   - Use `on conflict (org_id) where is_default do nothing`. This conflict target is the partial unique index and covers the concurrent-insert race.
   - Leave the name index out of the target. A name clash with "Standard" then raises `unique_violation` on `seat_sets_org_name_key` and is not hidden. Per AC3 this loud failure is intended.
   - "Never had a default": with the guard in place, a default can't disappear, so "has a default row" is equivalent to "had one". No tombstone column is needed. Say this in the plan and README.
   - Race: two concurrent first-member inserts both pass the `not exists` check. The partial-index conflict target makes the second one a no-op. Concurrent first inserts may still hit the name index, which is the same loud error.
4. Consequence to decide: a member insert in an org that has a non-default "Standard" and no default now fails, and the member insert fails with it, because the trigger runs in the same transaction. This is acceptable only if no such org exists. Add a pre-check in the migration, a `do $$ ... raise exception` when any org has a "Standard"-named non-default set and no default. That fails the deploy loudly instead of breaking logins later. Since defaults have been seeded since SIM-104 and nothing deletes them, this should be empty in practice.
5. Expand-only for the previous image: it never deletes or un-defaults the default and only calls the seed through the trigger, so it works. The seed signature is unchanged.
6. Tests (DB):
   - Delete of the default is refused.
   - `is_default` true → false is refused.
   - Deleting or renaming a non-default set still works.
   - Updating other columns of the default (name, hidden=false) still works. Check `src/server/seat-sets/seat-sets-edit.db.test.ts` so the edit paths keep passing.
   - A second member insert leaves one "Standard".
   - Clash case: create an org via direct insert with a non-default "Standard" and no default, then call the seed and expect the unique violation on the name index. Note this fixture needs a set that is not the default, which is fine because the guard only protects defaults.
7. schema-check: add the same cases as a new section near line 1860, plus a check that the trigger exists. README note: describe the guard and the seed change. Rollback note: drop the trigger, then restore the old seed body (`on conflict do nothing`) from `20261203120000_seat_sets.sql`. The migrator is forward-only, so rollback is a new migration, not an edit.
8. High path (migration): plan approval is required, and the PR is never auto-merged.

**Risks**
- Any later org-deletion or cleanup (a future purge, test teardown deleting seat sets directly) will be blocked by the delete guard. Do a quick grep of the DB test helpers for teardown. The guard needs a documented escape hatch for that future case, for example drop the trigger, or a `session_replication_role` / `set local` flag. Don't add the escape hatch now (R4), only note it.
- The plpgsql functions have no pinned `search_path`. That is out of scope per the ticket, but don't introduce new unqualified references beyond what exists.
- The pre-check in the migration could block deploy if prod data has a clash. It is the intended failure mode, but ask Ming to confirm the prod and shared DB state is clean.
- Before the guard, a default could be hidden only if `hidden` was set. The existing `default_not_hidden` check already covers that.

**Open questions**
- Should the delete guard also cover `truncate`? I'd skip it unless Ming wants parity with audit_log.
- Should the clash fail the member insert (my recommendation: yes, loud) or only log a notice? AC3 says not silent, so raise.
- Does any org already have a non-default "Standard" and no default? A query against the shared DB (Ming) would settle it.
