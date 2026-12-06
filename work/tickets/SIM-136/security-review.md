## Attempt 1

Summary: no blockers and no should-fix items. SIM-136 attempt 1 passes R6, R7, R2 and R3 from a security view. I have two low-risk notes.

Caveat first: I had no Bash in this run, so I couldn't run `git diff` or any checks. I took the changed-file list from `/home/user/simap/work/tickets/SIM-136/impl-log.md` ("Out-of-plan files: None") and read the product files directly. Check results (typecheck, test, test:db, schema:check) are the implementer's report, not re-run by me.

**Findings**

🟢 **R6 org scoping**
- `/home/user/simap/src/server/org-settings/org-settings.ts:11,26-45`: every statement goes through `orgQuery` with `org_id = $1`, and `$1` is always the verified `scope.orgId` (`/home/user/simap/src/server/http/org-scope.ts:24`).
- `/home/user/simap/src/app/api/org/settings/route.ts:16,33`: the org comes only from `ctx.scope`. The validator rejects any extra body key (`/home/user/simap/src/lib/validate/season.ts:10`), so a client cannot slip in `org` or `org_id`.
- Roles: `tier: "admin"` is enforced by `withAuth` → `accessFromToken` (`/home/user/simap/src/server/http/with-auth.ts:77-81`), so only org_roles or the D86 grant count. The season is never read for authorization.
- An org isolation DB test exists (`/home/user/simap/src/server/org-settings/org-settings.db.test.ts:74`).

🟢 **R7 auth codes**
- The handlers have no 401/403 of their own. 403 for Manager/User, `member_deactivated`, and the D86 super-admin access audit all happen in the wrapper before the handler runs (`with-auth.ts:81,94-111`).
- PUT returns its 400 and 422 before any DB call (`route.ts:24-32`). After the write, the only possible error is the wrapper's 500.
- In `/home/user/simap/src/app/api/me/route.ts:52`, `getOrCreateMember` can return its own status. That code existed before this ticket and the ticket did not change it; the season read comes after it.

🟢 **R2 migration**
- `/home/user/simap/db/migrations/20261206150000_org_settings.sql`: one `create table` with `lock_timeout`, a primary key on `org_id`, and a format-only check. No existing object is changed, so the previous image keeps working.

🟢 **R3 secrets and logs**
- No new env vars and no secrets.
- `readSeason` logs only `{event:"org_season_read_failed"}`, with no error text or PII (`me/route.ts:38`).
- Audit meta holds only the old and new keys (`org-settings.ts:51`).

🟢 **Input validation**
- The body must be exactly `{season}`.
- The key is checked against the in-code list with exact matching, no regex (`/home/user/simap/src/lib/season.ts:11`), and the DB adds a format check behind it.
- All SQL is parameterized (`$2`/`$3`); no string building.
- The client parses the season the same way (`/home/user/simap/src/lib/identity/flow.ts:134`).

🟢 **Audit logging**
- Each PUT writes exactly one `org_settings.season_set` row with `{from,to}`, in the same transaction as the write (`org-settings.ts:25-53`).
- Locking the row with `for update` first means two racing first writes still record the right old value (test at `org-settings.db.test.ts:95`).
- A super-admin write also gets the wrapper's `access.super_admin` row.

💭 **Note 1 (`org-settings.ts:42`, `$3::uuid`):** if `ctx.sub` is ever not a uuid, the transaction rolls back and the caller gets a 500. For a D86 super-admin, the wrapper's access-audit row is already written by then (`with-auth.ts:104`), so it would record a write that never happened. This matches the plan's stated assumption and the existing `audit_log.actor_sub uuid` constraint. No change needed.

💭 **Note 2 (`org-settings.ts:38`):** the audit `from` value is the raw stored key, not passed through `parseSeason`. That is intended, so a key no longer in the list is still recorded. It cannot carry anything unexpected because the DB check limits it to `^[a-z][a-z0-9-]{0,31}$`.

**Follow-ups (out of scope)**
- None from a security view. The implementer noted two pre-existing test problems: `scripts/ci-workflows.test.ts` fails on `release.yml` runs-on, and the `manage.db.test.ts` device-visibility test looks flaky.
