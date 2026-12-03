# Security review — SIM-126.1

## Attempt 1

**Verdict: PASS (no blockers, no should-fix findings).**

The auditor read the code but ran no commands (no Bash in its session), so the checks and `pnpm test:db` are not verified by it (R5 stays with the orchestrator and CI).

### Findings

**🔴 Blockers:** none.

**🟡 Should-fix:** none.

**🟢 Notes (all confirmed, no action needed)**

1. **Admin gate comes first (R7, D86).** `src/app/api/devices/import/route.ts:14`
   - `if (!canCreate(ctx.tier)) return apiError(422, "not_allowed")` is the handler's first line. It runs before `getPool()` (l.15), `readBytes` (l.17) and every query.
   - `canCreate` is `tier === "admin"` (`src/lib/devices/rules.ts:18`). `withAuth` already maps the D86 grant to the admin tier (`with-auth.ts:16,81-88`).
   - The only side effect before the gate is the wrapper's existing `access.super_admin` audit row for super-admin POSTs (`with-auth.ts:101-111`). That is plan assumption A6 and happens after every 401/403 return, so it is fine.

2. **No 401/403 after a write.**
   - The handler never returns 401 or 403.
   - Every refusal in the service (`src/server/devices/import.ts:160, 172, 199-206`) is 409, 422 or 503. All of them come before the transaction or after `withTx` rolls back (`src/server/db/tx.ts:17-23`).
   - Errors that aren't mapped become a 500 from the wrapper (`with-auth.ts:115-118`), after the rollback. `apiFetch` never replays a 409, 422, 503 or 500.

3. **Every query and insert is scoped to the org (R6).** Each one goes through `orgQuery` with `org_id = $1`:
   - advisory lock: `import.ts:143-144, 169`
   - "taken" checks, catalog types and members (active only, `m.org_id = $1`): `import.ts:46-69`
   - devices insert, via the `(select $1::uuid as org_id) o` guard: `import.ts:125-133`
   - audit insert: `import.ts:136-141`
   - notifications, joined through members of the scope org: `write.ts:25-35`
   - The FK `devices_owner_fkey (org_id, owner_id)` also pins owners to the org.
   - `members.tier` is never read. Owner ids come only from the scoped member lookup (`device-import.ts:193-198`).

4. **SQL text is built only from constants.**
   - `INSERT_DEVICES`, `INSERT_AUDIT` and `ADVISORY_LOCK` are module constants. Every CSV value goes in as a bound, typed `unnest` array element (`import.ts:175-194`).
   - The only `${…}` in SQL text are:
     - the literal-typed `column` union (`import.ts:43,49`)
     - the constant lock clause (`import.ts:68`)
     - `NOTIFICATION_LIMITS.cleanupBatch` (`write.ts:54`), which already existed
   - No CSV header or cell ever reaches the SQL text.

5. **Transaction and locks are correct.**
   - Timeouts are set transaction-locally with bound `set_config(..., true)` values (`import.ts:165-168`), so they reset at commit or rollback.
   - The per-org `pg_advisory_xact_lock` is a heavyweight lock, so `lock_timeout` applies to it and it gives 55P03 → 409 `import_busy` (`pg-error.ts:36-41`, `import.ts:199-201`).
   - Members are locked `order by m.id for share of m`. The LockRows step sits above the sort, so locks are taken in id order.
   - Deadlock check: a concurrent `deactivateMember` takes FOR UPDATE on the member first, then waits. The import waits on nothing that transaction holds. A unique-index wait on a concurrent single create is also bounded by `lock_timeout` (→ `import_busy`) or surfaces as 23505 → 409 `*_taken` after rollback (`tx.ts:46-47`).
   - Validation errors throw `Abort` before any write (`import.ts:172`).

6. **Notification recipients are correct.**
   - Recipients are only member ids the scoped, `for share` lookup resolved, one event per member (`import.ts:236-245`).
   - The insert joins `members m on m.org_id = o.org_id` and drops the importer with `m.sub <> $2` (`write.ts:33-34`). `members.sub` is `not null` (`20261120150000_init.sql:40`), so this filter never drops a real recipient by NULL comparison.
   - A super-admin importer has no member row, so every receiver is notified, as specified.
   - `pg_notify` carries ids and kind only.
   - The DTO allow-list keeps `count` only when it is a positive integer (`build.ts:189-191`).
   - No other org's members can be reached.

7. **The migration is expand-only and safe.** `db/migrations/20261204090000_notification_device_import.sql:3-9`
   - It drops and re-adds the check with exactly the 11 previous kinds (they match `20261203150000_notifications.sql:18-21`) plus `device_import_assigned`, under `set local lock_timeout = '5s'`.
   - The runner wraps the file in one transaction, so there is no window without the constraint.
   - The previous image never writes the new kind. The README and schema-check entries exist.

8. **No PII or secrets in logs.**
   - The service and route add no logging.
   - The wrapper logs only `{event, code}` (`with-auth.ts:117`), not `err.detail`, so CSV values in pg error details (such as a 23505 key) never reach the log.
   - Audit meta holds `note` and `inventoryNumber`, the same as manual `assignDevice`. That data is stored in the DB, not logged.
   - No new env values or secrets (R3).

**💭 Minor nits (optional)**
- `src/server/devices/import.ts:206`: `out.status as 409 | 422` hides that `Refusal.status` also allows 404. No current path returns `not_found`, but an exhaustive narrowing would be safer than the cast. This is not a security issue.
- `src/server/devices/import.ts:173`: `if (rows.length === 0) return report` can't be reached today, because phase 1 refuses files with no rows and every error-free row is written. It is harmless.

### Follow-ups (out of scope)
- The import lock serializes imports only. Single device creates don't take it. Their races are covered by the 23505 → 409 mapping, which is the intended design (AC2c), so nothing needs to change now.
