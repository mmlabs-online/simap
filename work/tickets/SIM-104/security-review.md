# Security review — SIM-104

## Attempt 1

Agent: security-ai-generated-code-auditor. It only read code (no shell), so it did not run `test:db` or `schema:check`.

**Verdict from security: no blockers (no 🔴).** Org scoping, trigger and function safety, and expand-only compatibility all hold up.

### 🟡 1. Backfill aborts the whole migration if an org's catalog was seeded but `desk.single` or `chair.office` was later removed
`db/migrations/20261203120000_seat_sets.sql:39-45, 71-74`.
- `seat_sets_seed` calls `map_items_seed`, which only inserts rows the first time a `map_item_catalogs` row is created (`20261125200000_map_items.sql:59-60`; "a deleted row stays deleted").
- After that, the Standard insert relies on both rows still being in `map_items`. If either is gone for any existing org, the insert fails with 23503 on `seat_sets_desk_fkey` / `seat_sets_chair_fkey`. The single migration transaction then rolls back and the deploy fails.
- No app path deletes `map_items` (only tests do), so this needs a manual DB edit. Likelihood is low, but a failed High-path deploy is a high impact.
- Fix: a pre-deploy check on prod that must return zero rows. No SQL change is needed.
  ```sql
  select c.org_id from map_item_catalogs c
  where not exists (select 1 from map_items m where m.org_id = c.org_id and m.builtin_key = 'desk.single')
     or not exists (select 1 from map_items m where m.org_id = c.org_id and m.builtin_key = 'chair.office');
  ```

### 🟡 2. `on conflict do nothing` without a conflict target hides why a seed was skipped
`db/migrations/20261203120000_seat_sets.sql:42-44`.
- Today it correctly absorbs only `seat_sets_org_default_key`, which keeps the seed idempotent (tests `seat-sets.db.test.ts:49-76`).
- The members trigger (line 56) runs the seed on every member insert. Once SIM-106 allows editing sets, two problems appear:
  - If an org ever has no default set, the next member insert quietly re-creates "Standard". That is the opposite of the map_items rule that a deleted row stays deleted.
  - If a non-default set already uses the name "Standard", the conflict on `seat_sets_org_name_key` is swallowed and no default is created.
- Fix, a follow-up for SIM-106 rather than this ticket:
  - Make the default set impossible to delete or un-default in the DB, or add a "seeded once" marker like `map_item_catalogs`.
  - Document the expected behaviour in the migrations README.

### 🟢 3. Functions run with the caller's rights (no privilege escalation)
`20261203120000_seat_sets.sql:39, 49, 60`.
- `seat_sets_seed`, `members_seed_seat_sets` and `seats_default_seat_set` are all SECURITY INVOKER (none is `security definer`).
- `search_path` is not pinned. Hijacking it would need CREATE rights on an earlier schema, which only the owning `simap` role has. This matches the existing `map_items_seed` and `members_seed_*` functions.
- Optional hardening, across all functions later: `set search_path = public, pg_temp`.

### 🟢 4. R6 org scoping is correct
- `seat_sets.org_id` is not null and has `unique (org_id, id)` (lines 7, 17).
- The map-item FKs are composite: `(org_id, desk_key)` and `(org_id, chair_key)` → `map_items (org_id, builtin_key)` (lines 24-27).
- `seats_seat_set_fkey` is `(org_id, seat_set_id)` → `seat_sets (org_id, id)` (lines 34-35). Both update and insert are tested (`seat-sets.db.test.ts:170-189`; `scripts/schema-check.mjs:1776-1786`).
- The default-lookup trigger filters on `s.org_id = new.org_id` (line 62). An explicit `seat_set_id` is left untouched (`when (new.seat_set_id is null)`, line 68) and is still checked by the FK.
- `listSeatSets` goes through `orgQuery`, which enforces `org_id = $1` bound to `scope.orgId` (`src/server/seat-sets/seat-sets.ts:22-27`; `src/server/http/org-scope.ts:21-24`).
  - The only value placed into the SQL text is the constant `SEAT_SET_LIMITS.list`, so there is no injection risk.
  - Cross-org isolation is tested (`seat-sets.db.test.ts:215-230`).

### 🟢 5. Expand-only: the previous image keeps working
- The migration only adds: a new table, a nullable `seats.seat_set_id`, and an FK checked against an all-null column.
- The backfill `update seats ... set seat_set_id` (lines 76-78) does not fire the existing update triggers:
  - `seats_primary_owner_trg` fires only on `update of occupant_id` (`20261120150000_init.sql:269`).
  - `seats_occupant_room_enabled_trg` fires only on `update of occupant_id, room_id` (`20261201150000_room_disable.sql:22`).
- `updated_at` is not changed.
- Seat and member inserts from the previous image get Standard from the triggers (`schema-check.mjs:1796-1802`).
- The new `on delete restrict` to `map_items` adds no failure for the previous image, because it has no path that deletes map items.

### 🟢 6. Locking and the transaction are reasonable
- `set local lock_timeout = '5s'` and a single transaction.
- The backfill holds row locks on seats until commit, which is acceptable at current data size.
- The triggers are created before the backfill (lines 56-68 run before 71-78), so seats inserted during rollout are covered.

### 🟢 7. `listSeatSets` includes hidden sets
`src/server/seat-sets/seat-sets.ts:17`. The doc comment says callers filter. This is the org's own data and there is no API yet, so it is not a security issue.

### Follow-ups (out of scope)
- **SIM-106:**
  - Enforce in the DB that the default set cannot be deleted or un-defaulted, and decide whether a missing default should be re-seeded (finding 2).
  - Map 23503/23505 on `seat_sets_*` constraints to 409/422 domain codes, not 500.
- **Later contract migration:** make `seats.seat_set_id` NOT NULL (already planned).
- **Optional hardening ticket:** pin `search_path` on every plpgsql function.
