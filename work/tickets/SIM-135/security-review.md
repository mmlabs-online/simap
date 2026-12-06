# SIM-135 — security review (security-ai-generated-code-auditor)

## Attempt 1

**Verdict: no blockers and no should-fix items. Security-wise this is fine to pass.**

Limitation: no Bash in the auditor's session, so it could not run `git diff origin/main...HEAD` or any checks. It reviewed the working-tree files directly and compared the new migration with `db/migrations/20261126120000_map_items_new_builtin.sql`.

### Findings

No 🔴 blockers. No 🟡 should-fix items.

🟢 **1. R6 org scoping holds.** `db/migrations/20261206120000_map_items_more_floors.sql`
- Seed function (lines 9-93): every row uses the `p_org` argument; the catalog marker row is keyed by `p_org` (line 11).
- Backfill (lines 98-125): org IDs come only from `map_item_catalogs` (`c.org_id`); the name-clash check (lines 100-101) is limited to `m.org_id = c.org_id`; conflict target `(org_id, builtin_key)` is the PK.
- No roles or `members.tier` read; no authorization surface change.

🟢 **2. R2 expand-only holds.**
- Only DDL: `create or replace function map_items_seed(p_org uuid) returns void`, same signature as SIM-042; callers (`members_seed_map_items`, `20261125200000_map_items.sql:122`; `20261203120000_seat_sets.sql:41`) keep working.
- Body = SIM-042 body (59 rows) + 18 floor rows (77); the 59 unchanged. No table/column/constraint/index change, no UPDATE/DELETE, no applied migration edited.
- Previous image reads only rows whose key is in its library (comment lines 4-5).
- Re-run safe: the PK arbiter skips rows before the name index is hit.

🟢 **3. SECURITY DEFINER / search_path: no new exposure.** `map_items_seed` stays SECURITY INVOKER; no migration uses `security definer`. 💭 If ever made DEFINER, add `set search_path = pg_catalog, public`.

🟢 **4. No SQL injection.** No dynamic SQL in the migration. `scripts/schema-check.mjs:1009-1016, 1025` interpolates hard-coded key constants (test script, no outside input; org passed as `$1`). 💭 Optional: `= any($2::text[])`.

🟢 **5. Name-clash fallback is safe.** Longest fallback `floor xmas gingerbread house (built-in)` = 39 chars (< 60, `map_items_name_check`). A second clash raises 23505 and stops (documented lines 95-97). Tested in `src/server/map-items/map-items.db.test.ts:201-235`.

🟢 **6. No sensitive data reaches the client.** Only public sprite keys, key-based names and atlas tiles. No network calls, `process.env`, `child_process`/`exec`/`spawn` or `eval` in `scripts/sprites/floors.mjs`, `placeholders.mjs`, `preview/*.js`. No new env or secrets (R3). Reference images are not bundled.

### Follow-ups (out of scope, not security)
- `scripts/schema-check.mjs:962-1030` checks the SIM-135 backfill only on pre-SIM-042 orgs (e.g. `stage2Org`, 76 rows); a SIM-042-era org (59 → 77) is covered only by the DB test. Optional symmetry fix.
- Schema-check labels still say "SIM-042 backfill" while covering SIM-135 keys (lines 1012-1013); rename for clarity.
