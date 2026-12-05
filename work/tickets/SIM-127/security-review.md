# Security review — SIM-127

## Attempt 1

**Verdict: PASS (no blockers).** No 🔴 or 🟡 issues. All four focus points hold. Two 🟢 test-hardening notes.

The auditor could only read files (no git diff, no checks run). It reviewed the current files against `plan.md`. Whether the checks are green (R5) is for the orchestrator to confirm.

### Focus points

1. **The notification is written in the same transaction as the assign.** `src/server/devices/devices.ts:557` calls `writeNotifications(c, …)` with the transaction client `c`, inside the `inTx` callback that opens at :514. It is the last write, after `writeAudit` (:545-556) and before `reload` (:558). `writeNotifications` also sends its `pg_notify` on the same client, so the signal goes out only on commit (`src/server/notifications/write.ts:57-66`). A later throw rolls back both the row and the signal.

2. **R7 holds: every refusal comes before any write.**
   - `canAssign` returns 422 `not_allowed` before any query (:513).
   - Inactive or missing member: 422 (:521).
   - Unknown device: 404 (:529).
   - Owned device: 409 (:530).
   - Pending handoff: 409 (:537).
   - The update, audit row and notification all come after these (:538-557). No 401/403 is produced inside this function.

3. **R6 holds: the recipient is scoped to the org and cannot be in another org.**
   - The member is first resolved with `org_id = $1 and id = $2 for share` (:518), so a member ID from another org is refused with 422 before any write.
   - The insert also joins `members m on m.org_id = o.org_id and m.id = e.member_id` (`write.ts:33`), and `o.org_id` comes from `scope`, which comes from the token. So even without the earlier check, a member ID from another org could not get a row.
   - Recipients are never chosen from `members.tier` (D127 respected).

4. **Self-assign writes no notification.** `write.ts:34` drops the row when `m.sub <> $2::uuid` (the actor's sub) is false. `members.sub` is `not null` (`db/migrations/20261120150000_init.sql:40`), so no NULL comparison can drop a real recipient. An actor with no member row (portal Admin, D86 super-admin) still notifies the member, which is the intended behaviour.

5. **No PII in the payload or logs.**
   - The payload is `{ count: 1 }` with `entity_type 'device'` and the device ID (`src/lib/notifications/build.ts:148-154`).
   - There is no device name, inventory number, MAC, serial, note or actor identity.
   - The `pg_notify` carries only org ID, member ID and kind (D93, `write.ts:64`).
   - The change adds no logging.
   - The inventory number and note go only into the existing audit `meta` (:550-555), which this ticket did not change.

6. **No migration and no secrets.** The plan says `db/migrations/**` and `NOTIFICATION_KINDS` are untouched; the orchestrator should confirm that in the diff. The change adds no env names and no code that reaches the client. The import of `@/lib/notifications/build` from server code is allowed under R1. The doc comments at `devices.ts:499-503` and `build.ts:142` are accurate.

### Findings

- 🟢 `src/server/devices/devices.db.test.ts:843,848`
  - **Gap:** the refused case that uses a member from another org (`assignValue(other.x)`) only checks notifications in `w.orgId`. A mistake that wrote the row into the other org would not be caught.
  - **Fix:** after line 848, add `expect(await notificationRows(other.orgId)).toHaveLength(0);`.

- 🟢 `src/server/devices/devices.db.test.ts:830-849`
  - **Gap:** the plan's AC3 lists "unknown/other-org device (404)", but the test covers only `randomUUID()` (unknown). A device that exists in another org is not tested. The code is safe because the device lookup is filtered by `org_id` (:525), but this R6 path has no notification assertion.
  - **Fix:** add a refused call with `await inventoryDevice(other.orgId)` as `deviceId` and `assignValue(w.x)`, and assert no notifications in either org.

The other tests match the plan:
- One row with kind, entity and `{count:1}` (:805-819).
- Self-assign writes the audit row and no notification (:821-828).
- Inactive member, user tier, owned device and pending handoff are all refused with no notification (:838-848).

### Follow-ups (out of scope, R4)
- SIM-128 (bulk assign) should keep this order: all refusals first, then the writes, with `writeNotifications` last in the same transaction. It should also pass `actorSub` so self-assign is still dropped (plan A4).
