## SIM-271 DB consult (read-only; nothing was run, so the SQL below is untested)

### Findings
- `/home/user/simap/src/server/members/gate.ts` does one `members` lookup today. No row means `active`. The wrapper turns any throw into 503.
- `orgQuery` (`/home/user/simap/src/server/http/org-scope.ts`) only needs `org_id = $1` somewhere in the text.
- `org_settings` has one row per org (PK `org_id`), created lazily, so most orgs may have none.
- `setOrgSettings` (`/home/user/simap/src/server/org-settings/org-settings.ts`) ensures the row, locks it `for update`, then updates only `season`, `effects`, `updated_at` and `updated_by`.
- `/home/user/simap/scripts/schema-check.mjs` check "28 org_settings columns exist" asserts `length === 5`. It will fail once the column is added.
- I found no DB constraint on audit action names, so a new action needs no migration.
- About 80 route tests stub `memberGate: async () => "active"`. Widening the string union keeps them compiling; changing the return to an object would not.

### Recommendations
1. **Migration** (AC "expand-only", R2). Add a new file dated after `20261223140000`, for example `db/migrations/<ts>_org_settings_maintenance.sql`, plus a note in `db/migrations/README.md`.
   ```sql
   set local lock_timeout = '5s';
   alter table org_settings
     add column maintenance_enabled boolean not null default false;
   ```
   A constant default means no table rewrite. No index, backfill or CHECK is needed. The previous image's `insert (org_id)` takes the default and its `update` leaves the column alone.

2. **Gate query** (one round trip, either row missing). Scalar subqueries always return exactly one row:
   ```sql
   select (select status from members where org_id = $1 and sub = $2) as status,
          (select maintenance_enabled from org_settings where org_id = $1) as maintenance
   ```
   - A missing member gives `status` null (active). A missing settings row gives `maintenance` null, so test `maintenance === true`.
   - Both subqueries are org-scoped, which satisfies `orgQuery` and R6. The existing regex in `gate.test.ts` (`org_id = $1 and sub = $2`) still matches.
   - The cost is two unique-index lookups. Do not use `members left join org_settings`: it returns no row for a first-visit member and so skips the switch.

3. **Gate contract.** Return `"deactivated"`, else `"maintenance"`, else `"active"`, in that order. The wrapper refuses `"maintenance"` only when `tier !== "admin"`, before the super-admin access audit and the handler (R7). The tier stays token-only; do not select `members.tier` (R6, D127).

4. **Admin notice.** The wrapper already knows the flag for Admins, so it can expose it as `ctx.maintenance` for `/api/me`. This avoids a second read and leaves `getOrgSettings` and the season PUT shape unchanged. `org-settings.db.test.ts` pins that shape with `toEqual`.

5. **Write** (AC "one audit row with old and new value"). Add a separate `setMaintenance(pool, scope, actorSub, enabled)` in `org-settings.ts`, in one `withTx`:
   - `insert (org_id) ... on conflict do nothing`
   - `select maintenance_enabled ... for update`
   - `update ... set maintenance_enabled = $2, updated_at = now(), updated_by = $3::uuid`
   - `writeAudit` with action `org_settings.maintenance_set` and meta `{from, to}`

   If `from === to`, return without updating or auditing, so that only real changes are logged. This differs from the season setter, which always audits, so state it in the plan.

6. **Concurrency.** The two setters lock the same row and write disjoint feature columns, so neither can overwrite the other's values. This includes the first-ever insert race under READ COMMITTED. Only `updated_at` and `updated_by` are shared (last writer wins); I saw no reader of them, and the audit log is the record. Never add `maintenance_enabled` to the `set` list of `setOrgSettings`.

7. **schema:check** (`/home/user/simap/scripts/schema-check.mjs`, section 28):
   - Change the column count from 5 to 6.
   - Assert the column is `boolean`, not null, default `false`.
   - Assert a row inserted with only `org_id` reads `false`.
   - Assert an explicit null is refused with 23502.
   - Optionally add "1 later run applies org_settings_maintenance" next to the existing ones around line 880. The existing `includes("org_settings")` check would not prove the new file ran.

8. **Tests.**
   - Unit (`gate.test.ts`): no member row with switch on gives `maintenance`; null `maintenance` gives `active`; deactivated with switch on gives `deactivated`. The current mocks returning `[]` still work if the code reads `rows[0]?.`.
   - DB (`pnpm test:db`): run the real gate SQL for all four present/missing combinations and for two orgs, since mocks cannot catch SQL or column errors. Also test that toggling keeps season and effects, and the reverse.

### Risks
- **All-org lockout.** Every request of the new image reads the new column. If it serves before the migration, each request fails with 42703 and answers 503 for every org, Admins included. `release.yml` says deploy runs migrate before replacing the app; keep that order. Local dev needs `pnpm migrate`.
- **Rollback fails open.** The previous image ignores the column, so rolling back during maintenance lets everyone in again. This is acceptable for R2, but note it in the PR.
- **Future DDL on `org_settings`** will now stall every request while it holds or waits for its lock (bounded by `lock_timeout`; pool `max` is 5). Mention it in the README note.
- **In-flight requests** that passed the gate before the commit still finish, writes included. "While on" effectively means requests gated after the commit; do not add locking to the gate.

### Open questions
- Should a no-op toggle write an audit row? I recommend no.
- A Manager or User on a first visit during maintenance gets no `members` row, because the refusal comes before `/api/me` creates it. This looks intended (no side effects under R7); please confirm it in the plan.
