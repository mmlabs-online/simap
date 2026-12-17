# Security review: SIM-243

## Attempt 1

**Verdict: PASS from a security point of view. I found no 🔴 or 🟡 issues.** I read the code only and ran no checks, so the evidence for green checks (R5) has to come from `impl-log.md` or the main review.

### What I checked
- `db/migrations/20261217170000_lottery_interval_minutes.sql:14-22`:
  - It adds two nullable columns with no default, one named check (`between 1 and 1440`), and a backfill `update ... where draw_interval_minutes is null`.
  - There are no grants, role or owner changes, functions, triggers, `security definer` objects, secrets or env references.
  - It sorts after `20261217160000_lottery_any_order.sql`. It is a new file and is expand-only, so R2 holds.
  - It uses `set local lock_timeout = '5s'`, as the other migrations do.
  - `hours * 60` is at most 1440, so it can't overflow or break the new check.
- R6:
  - The backfill updates every org's row. That is correct here, because each row is set from its own value and nothing crosses between orgs.
  - No app code reads or writes the new columns, and no authorization logic depends on them.
- `scripts/schema-check.mjs`:
  - Stage 12 (559-581), the `laterOnly` entry (592) and the "later run applies" check (634-636) seed rows with parameterised inserts and random UUIDs.
  - Section 45 is updated: the constraint list (6143) and the defaults and loop checks (6259-6260, 6271).
  - Section 48 (7283-7355) uses only parameterised or constant SQL. The previous-image upsert runs inside `tx(..., false)`.
- `src/server/lottery/schema.db.test.ts:1390-1520`:
  - All queries are parameterised and scoped to the test's own orgs.
  - The backfill test runs the real `update` in a transaction that rolls back in `finally` (1473-1487).
  - The boundary values 0, 1, 1440, 1441 and null are covered.
  - The previous-image upsert still refuses hours 5.
  - No `select *` from `lottery_draws`, and nothing logs secrets.

### Findings
- 🟢 **Accepted rollout drift** (migration:7-8). This is a data-integrity issue, not a security one.
  - If an old image changes an org's hours on a backfilled row, that org's minutes stay out of date until the next Admin save.
  - Only that org's own Admin can trigger it.
  - It is documented in the migration and was accepted in OQ-322.
- 🟢 **The backfill test is not scoped** (schema.db.test.ts:1475-1476).
  - It runs `update lottery_settings ... where draw_interval_minutes is null` over every row of the throwaway test DB and holds the locks until rollback.
  - If test files run in parallel, other lottery tests may wait briefly.
  - Optional fix: add `and org_id = any($1)`. That would stop it running the migration's exact text.

### Follow-ups (SIM-244/245/247)
1. **SIM-245:**
   - Validate the interval server-side: an integer from 1 to 1440.
   - Validate any client-supplied anchor: a well-formed timestamptz within a sensible range.
   - Scope the upsert by the token's `org`, gated by the Admin role from `org_roles` or the D86 grant (R6).
   - Return 422 for invalid input; 401 and 403 come only from the auth wrapper (R7).
2. **SIM-244:**
   - Read the interval as `coalesce(draw_interval_minutes, draw_interval_hours * 60)`.
   - Any loop over all orgs must use each row's own `org_id`.
3. **SIM-247:**
   - Drop the hours check and column only after no previous image is running.
   - Before setting minutes `not null`, backfill the rows the old image inserted with NULL minutes during the rollout.
