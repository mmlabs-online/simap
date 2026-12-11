# Security review — SIM-168

## Attempt 1

**Verdict:** I found no blockers (🔴) and no should-fix (🟡) items. The schema side is sound under R2 and R6. I checked by reading the code only, without a database, and did not run any check commands. The rest are 💭 notes, mostly for SIM-169 to carry.

### What I checked
- **R2 (forward-only, expand-only).** `/home/user/simap-wt168/db/migrations/20261210090000_missions.sql` contains only `create table` and `create index`. It has no `alter` or `drop` on existing objects, sets `lock_timeout`, and includes a rollback note. Its timestamp comes after the latest migration, `20261209140000_map_items_decor.sql`. The README bullet is at `/home/user/simap-wt168/db/migrations/README.md:276-284`.
- **R6 schema.**
  - Both tables have `org_id uuid not null` (lines 11, 36).
  - Every FK is composite with `org_id` first (lines 24, 47-49).
  - Every unique key starts with `org_id` (lines 23, 45-46).
  - All four indexes lead with `org_id` (lines 57-64).
  - The `decided_by` FK uses MATCH SIMPLE, so it skips the check only when `decided_by` is null. A cross-org decider still fails.
  - FKs have no `on delete`, so they restrict. That is safe because members are never hard-deleted (no `delete from members` in `src/`).
  - The cross-org cases are tested at `/home/user/simap-wt168/src/server/points/missions.db.test.ts:272`.
- **R6 queries.** All five helpers in `/home/user/simap-wt168/src/server/points/missions-sql.ts` go through `orgQuery`, which binds `$1 = scope.orgId`:
  - The root alias is filtered by `org_id = $1` at lines 114, 136, 172, 209 and 231.
  - Every join and correlated subquery matches on `org_id` (lines 44, 59, 135, 137-138, 171, 173-174, 208, 230).
  - No path reaches another org's rows.
- **Safe SQL.** Every value is passed as a `$n` parameter and there is no `select *`. The only text built into the SQL is the constant `ISO` and the `todayParam` placeholder name.
- **Link check** (line 27). It requires a lowercase `https://` and at least one non-space character, and caps the length at 2048. Tests reject `http://`, `javascript:`, a bare `https://`, a link with a space, and an over-length link (test lines 132-149).
- **Defaults.** The defaults are `status 'open'`, claim `status 'pending'`, `description ''` and `gen_random_uuid()` ids. None of them grants anything. `decided_check` (lines 52-53) is grouped as `(A = B) and C`, as intended. It allows `decided_by` to be null for a memberless D86 super-admin who decides a claim.

### 💭 Notes
1. 💭 `missions-sql.ts:47-57`, `acceptsClaimsSql(todayParam)` / `missionColumns(todayParam)`. This exported helper places its argument directly into the SQL text.
   - **Risk:** if SIM-169 ever passes anything other than a literal `"$n"`, it becomes an injection point.
   - **Fix:** narrow the type to `` `$${number}` `` (template-literal type), or add a JSDoc line saying "literal placeholder only".
2. 💭 `missions-sql.ts:114, 209`. `id` / `missionId` are bound to a uuid column. A value that is not a uuid makes Postgres throw 22P02, which surfaces as a 500 instead of a 404.
   - **Fix:** SIM-169 should validate the uuid shape in `src/lib/validate/` before calling these helpers, as PTS-10 requires.
3. 💭 `missions_link_check` (migration line 27). The check is correctly https-only, but it accepts any non-space characters after the scheme: userinfo (`https://a@evil`), other control characters, and Unicode look-alike hosts. It is also case-sensitive, so `HTTPS://` is refused, which is safe but strict.
   - **For SIM-169/170:** parse with `new URL()` in the validator, normalise the scheme to lowercase, and refuse userinfo. Render the link with `rel="noopener noreferrer"` and never as `href` without the DB-checked value.
4. 💭 The migration header (lines 4-5) leaves several invariants to the API: claim transitions (no change after approved or rejected), creator-cannot-claim, and the max-claimants race. Approval writes a ledger row with `ref = claim id`. Two requirements follow for SIM-169:
   - Decide claims with a conditional `update … where org_id = $1 and id = $2 and status = 'pending' returning …`, and write the ledger row only when a row comes back, so a double approve cannot mint points twice.
   - Insert claims under `select … for update` on the mission row, as the plan already flags.
5. 💭 `missions-sql.ts:137-138`. The keyset cursor is looked up among open missions only. If the cursor mission closes between page loads, the next page is empty instead of continuing. This is a usability issue, not a security one, and has no cross-org effect.
6. 💭 Plan assumption 8 (removed members' pending claims are not cancelled) is still open as a follow-up. Pending claims from deactivated members count toward `TAKEN_COUNT_SQL` (`missions-sql.ts:43-44`), so they keep using up `max_claimants`.

### Follow-ups (out of scope)
- SIM-169: notes 1, 2, 3 (validator side) and 4.
- SIM-170 (UI): note 3, how the link is rendered.
- A later ticket: cancel deactivated members' pending claims (note 6).

## Attempt 2

**Verdict: no 🔴 and no 🟡 findings. Ready to pass from a security view.** I couldn't run `git diff 69505627..HEAD` because I had no shell. I read the changed areas directly in /home/user/simap-wt168 instead, and ran no check commands.

**What I checked:**
- **Cursor lookup** (`src/server/points/missions-sql.ts:137-138`):
  - It is now `(select c.created_at, c.id from missions c where c.org_id = $1 and c.id = $4::uuid)`.
  - It is still scoped to the org by `c.org_id = $1`, and `$1` is bound from `scope.orgId` through `orgQuery`.
  - The cursor is passed as the parameter `$4::uuid`; it is never put into the SQL text.
  - The old `status = 'open'` filter is gone. That only affects where the cursor points. The rows returned are still limited by `m.org_id = $1 and m.status = 'open'` (line 136).
  - If someone sends a cursor id from another org, the subquery returns NULL, so the comparison is never true. They get an empty page, with no data and no timing signal from the other org. This fixes attempt-1 note 5.
- **`todayParam` type** (`missions-sql.ts:47, 52`): it is now narrowed to `` `$${number}` ``, so only a literal placeholder like `"$3"` type-checks. That closes attempt-1 note 1. Callers pass literal `"$3"` (line 114) and `"$2"` (line 133).
- **Claims cursor** (`missions-sql.ts:173-174`): unchanged, and still scoped by `org_id = $1 and member_id = $2`.
- **Tests:**
  - `src/server/points/missions.db.test.ts:366-395` covers paging after the cursor mission is closed. Its raw `update` is a test-only fixture and uses a parameter.
  - `scripts/schema-check.mjs:3655-3724` (section 35) uses parameterized inserts only and checks the cross-org `created_by` FK (line 3722). No secrets are added.

### 💭 Notes
1. 💭 `missions.db.test.ts`: no test passes another org's mission id as `before`. The SQL handles it correctly (empty page). An optional one-line test would lock in the R6 behaviour of the new lookup. Put it in follow-ups or SIM-169; it doesn't need a rework.

Attempt-1 follow-ups for SIM-169 and SIM-170 still apply: notes 2, 3, 4 and 6.
