# Security review — SIM-093.3

## Attempt 1

## Security review: SIM-093.3 (device handoff notifications)

**Verdict: no blockers, no should-fix items.** The change meets R6 and R7 and does not leak data. I have two minor test notes and one follow-up. I had no Bash, so I didn't run any checks. Everything below comes from reading the code.

### Findings

🟢 **R6: only the intended member in the token's org receives the notification.** `/home/user/simap/src/server/notifications/write.ts:28-35`
- Every insert joins `members m on m.org_id = o.org_id and m.id = e.member_id`, and `o.org_id` is the scope org passed through `orgQuery`. An id belonging to another org's member joins to nothing, so no row is written.
- The recipient ids all come from rows already scoped to the org:
  - `startTransfer` (`handoffs.ts:202`): `v.toMemberId` was checked with an org-scoped `members ... for share` read (`:149-154`). `decideTransferStart` also refuses a recipient who is not active.
  - `confirmReturnOnce` (`:559`), `confirmExtensionOnce` (`:620-622`) and `closeHandoff` (`:384-388`): `h.from_member_id` comes from the locked `device_handoffs` row (`LITE`, where `org_id = $1`).
- The retention cleanup (`write.ts:51-54`) and `pg_notify` (`:60-61`) are scoped by org and recipient. The db test at `notifications.db.test.ts:645-681` confirms the other org's expired row is left alone.

🟢 **R7: notifications are written only on the success path, inside the transaction.**
- In all four call sites, `writeNotifications` runs after the last `throw refuse(...)` / `Abort` and after `writeAudit` (`handoffs.ts:178→202`, `547-549→559`, `596-599→620`, `358/362→385`).
- Everything runs inside `inTx`, so a later throw rolls the row back. A dropped `pg_notify` is also discarded on rollback.
- The `placement_changed` retry (`:663`) re-runs a transaction that was already rolled back, so it cannot create a duplicate.
- The diff adds no 401/403 codes. `handoff-rules.ts` has no 401/403 statuses.
- The fake-db test at `handoffs.test.ts:76-111` checks the order (audit insert before the notification insert) and that a refused start writes no notification.

🟢 **No other member's data in payloads.** `/home/user/simap/src/lib/notifications/build.ts:62-97`
- The payload is `{}` for all three builders. `toNotificationDto` (`:120-139`) keeps only the known keys anyway.
- The entity ids point to things the recipient can already see:
  - the handoff id for a transfer recipient (`to_member`) and for the former owner on a return (`from_member`);
  - the device id for the extension requester, who still owns the device.
- Names, inventory numbers and notes stay in the audit metadata and are never copied into notifications.

🟢 **The actor gets no notification.** `write.ts:34` (`m.sub <> $2`). `members.sub` is `not null` (`20261120150000_init.sql:40`), so this filter cannot silently drop a recipient. Tested cases:
- a Manager transferring a device on someone else's behalf notifies only the recipient (`notifications.db.test.ts:529-538`);
- a Manager approving their own extension gets nothing (`:636-642`).

🟢 **Cancel, decline and non-event paths.** `closeHandoff` writes a notification only when `action === "decline" && h.kind === "extension"` (`handoffs.ts:384`). These paths write nothing, and the test at `notifications.db.test.ts:541-583` confirms it:
- cancel of any handoff
- decline of a transfer
- transfer confirm
- take-back
- start return
- start extension

💭 **The "rolled-back confirm" test doesn't actually test a rollback.** `notifications.db.test.ts:645-655`: `handoff_stale` is refused at `handoffs.ts:548`, before any write, so no notification is ever written and then undone. A rollback after a write *is* covered generically for seats (`notifications.db.test.ts:138`), and `inTx` handles the device paths the same way. Optional: rename the test or its comment to "refused confirm writes nothing" so it doesn't overstate coverage.

💭 **No device test with a recipient from another org.** The device tests prove the other org's rows are untouched, but none passes another org's member id as a recipient. The SQL join and the org-scoped recipient check already block this, and the earlier "member and org isolation" test covers the shared writer. No change needed.

### Follow-ups (out of scope)
- A former owner who was deactivated while their return was pending would still get `device_return_confirmed`. This is harmless because it goes to their own org and their own row, and they can't read it once deactivated. Whether deactivation cancels pending handoffs belongs to the deactivation code, not this ticket.
- The plan already lists the remaining follow-ups: take-back and owner-of-a-Manager+-transfer notifications, and device label in the payload.

### Files reviewed
- /home/user/simap/src/lib/notifications/build.ts
- /home/user/simap/src/server/devices/handoffs.ts
- /home/user/simap/src/server/notifications/write.ts
- /home/user/simap/src/server/devices/handoffs.test.ts
- /home/user/simap/src/server/notifications/notifications.db.test.ts
- /home/user/simap/work/tickets/SIM-093.3/plan.md
- /home/user/simap/work/tickets/SIM-093.3/impl-log.md
