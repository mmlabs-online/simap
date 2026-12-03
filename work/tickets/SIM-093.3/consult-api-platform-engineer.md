# SIM-093.3 consult (API/contract): wiring `writeNotifications` for device events and Manager+ work

## Findings

**Blocker: simap cannot select Manager+ recipients from its own database.**
- `members` has no role or tier column (`db/migrations/20261120150000_init.sql:37`). Roles exist only in the verified token (`org_roles`, `src/server/identity/verify.ts`, R6).
- The Identity org-members read (`src/lib/validate/org-members.ts`, `UpstreamMember`) returns only sub, email, displayName and status. It carries no roles.
- `writeNotifications` resolves recipients by joining `members` (write.ts:28-34). The caller must therefore supply Manager+ member ids.
- I found no existing code that lists Manager and Admin members. The ticket's "Unit: recipient selection per event and role" and AC2 can't be met without a new source.

**Write paths to wire.** All of these already hold a transaction `c` and a `writeAudit` call, and `writeNotifications` goes last after the audit rows.

| # | Path | File | Recipients | Kind | Entity | Payload |
|---|---|---|---|---|---|---|
| 1 | `startTransfer` (handoffs.ts:137) | handoffs.ts | `v.toMemberId` | `device_transfer_waiting` | device | name or inventory number |
| 2 | `confirmReturnOnce` (handoffs.ts:526) | handoffs.ts | `h.from_member_id`, the owner | `device_return_confirmed` | device | as above |
| 3 | `takeBackOnce` (handoffs.ts:656) | handoffs.ts | previous owner (`p.d.owner_id`) | `device_return_confirmed`, see OQ3 | device | as above |
| 4 | `confirmExtensionOnce` (handoffs.ts:556) | handoffs.ts | `h.from_member_id`, the requester and owner | `device_extension_approved` | device | as above |
| 5 | `closeHandoff("decline")` (handoffs.ts:330), extension only | handoffs.ts | `h.from_member_id` | `device_extension_rejected` | device | as above |
| 6 | `startReturn` (handoffs.ts:205) | handoffs.ts | Manager+ fan-out | `work_device_return` | device | as above |
| 7 | `startExtension` (handoffs.ts:262) | handoffs.ts | Manager+ fan-out | `work_device_extension` | device | as above |
| 8 | `createRequest` (requests.ts:116) | requests.ts | Manager+ fan-out | `work_seat_request` | seat_request | seat and room |

- **Path 3 note.** Today `takeBackOnce` sends the owner nothing.
- **Path 4 note.** The approver's own action is dropped by the actor `sub` filter.
- **Path 5 note.** Return handoffs are never declined, and transfer decline is not an NTF event.
- **Path 6 note.** The owner can start a return, and so can a Manager+, so the actor filter matters.
- **Path 8 note.** Notify only when `ins.length > 0`. The duplicate-pending case returns the existing request, so a re-sent request must not notify again. This matters because R7's `apiFetch` can re-send.

**Paths that must not notify.**
- Cancel of a transfer, return or extension.
- Transfer decline.
- Transfer confirm.
- Request cancel.
- Admin direct assign.
- Note that a cancelled return or extension leaves the `work_*` rows stale, with no retraction. That is acceptable under "one row per event". The link target should handle the empty state.

**Bell UI expectations (`src/ui/notifications/notifications-state.ts:13-45`).**
- `device_*` and `work_device_*` kinds link to `deviceDetailHref(entity.id)` only when `entity.type === "device"`.
- Otherwise they fall back to `portalTabHref(..., "devices")` for the owner kinds and to `/devices` for the Manager+ kinds.
- `work_seat_request` always links to `/approvals`, whatever the entity.

**Existing contract.**
- `NotificationPayload` allows only `seat`, `room` and `reason`. `toNotificationDto` (`build.ts:83`) strips every other key. The copy functions receive this payload, and the bell copy for the device kinds probably reads only that payload.
- `NOTIFICATION_ENTITY_TYPES` already includes `device` and `device_handoff`.
- `NOTIFICATION_REASONS` has nothing device-related.

## Recommendations

1. **Entity id (AC1/AC2).** Use `entityType = "device"` with `entityId = deviceId` for all device and `work_device_*` kinds. The bell then deep-links to the device detail page.
   - A Manager+ can open any device (DEV-11).
   - The owner holds the device, so DEV-11 lets them open it too.
   - A transfer recipient who is not yet the owner gets 404 on detail (D69). So `device_transfer_waiting` should link to the portal devices tab, where the incoming transfer list is. Either use `entityType = "device_handoff"` for that kind alone (the UI falls back to the portal tab), or refine the link table. I recommend `device_handoff` + handoff id for `device_transfer_waiting` only. Document this as the decision that refines plan A3 of 093.2.
   - For `device_return_confirmed` the device is now in org inventory and the owner no longer holds it (clearDevice nulls the owner). Their device detail link would 404 under D69. Use `device_handoff` + handoff id for this kind too, so the UI falls back to the portal devices tab. The same applies to path 3 (take-back has no handoff, so use the device id with `device_handoff`, or add a UI refinement). Simplest rule to state: `device_return_confirmed` always links to the portal devices tab.
   - `device_extension_approved` and `device_extension_rejected` keep `device` + device id, because the owner still holds the device.
   - `work_device_*` use `device` + device id. Managers can open any device, so the link is not dead for any tier.
2. **Payload.** Extend `NotificationPayload` and `toNotificationDto` with an optional `device` string (name, with inventory number as fallback) and, for extensions, optionally `expiresOn` as a YYYY-MM-DD string. The UI copy files need matching text, but that is a small change.
   - Keep these as plain strings (no ids) so a stray key still cannot leak.
   - Do not put member names in the payload. Existing `seat`/`room` payloads set the precedent of short references.
   - Add builders in `src/lib/notifications/build.ts` (for example `deviceTransferWaiting`, `deviceReturnConfirmed`, `extensionDecided`, `workSeatRequest`, `workDeviceReturn`, `workDeviceExtension`). Keep recipients as a parameter so they can be unit tested.
3. **Manager+ recipient source.** This must be decided before implementation. Options:
   - **A. Persist a role snapshot on `members`.** Use a new expand-only migration adding `members.tier` (nullable text, or `is_manager_plus boolean`), stamped by the auth wrapper or `getOrCreateMember` on each request from `org_roles` (and the D86 super-admin grant). It is cheap and in-transaction. Its weakness is staleness: a Manager who has not signed in since being promoted is missed, and a demoted Manager keeps receiving notifications until the next sign-in (D7 already accepts token lag). Add a refresh from the member sync (not possible today, since the Identity read carries no roles).
   - **B. Call Identity inside the transaction.** I do not recommend this: it puts network I/O inside a locked transaction and creates a failure mode for the domain write.
   - **C. Resolve recipients before the transaction** from Identity, then pass ids in. This is racy and slow, and the Identity members read has no role field, so it is not possible today.
   - I recommend A, with a `members.tier_seen_at` or similar so staleness can be bounded. It also needs a ticket decision, because R2 requires a reviewed migration. It is still not a "stack change", but it extends the data model, so flag it to Ming.
4. **Recipient filters** (apply in one shared helper, for example `managerPlusRecipients(c, scope)` in `src/server/notifications/`):
   - Same org (join on `org_id`, R6).
   - Active members only (`status = 'active'`). Deactivated members must not accumulate rows (D125 sends them seat-released events only for their own seat).
   - Exclude members who left the org (`left_org_at is null`) and those pending removal (`removal_requested_at is null`).
   - Role at Manager or Admin (D126), including return events.
   - The actor is already dropped by `m.sub <> actorSub` in `writeNotifications`. Do not re-implement this. Note that the "my own action" filter is by sub, so a super-admin actor with no member row notifies everyone, which is correct.
5. **Same-transaction rules.** Call `writeNotifications` last, after `writeAudit`, so locks are unchanged.
   - Resolve the Manager+ id list with a read-only query inside the same `c`. Do not take `for share/update` on `members` (the lock order is documented in write.ts and rooms.ts).
   - Call it on the success path only; refusal and no-op returns must not notify (R7, `apiFetch` re-send).
   - Use one batched call per transaction. For `createRequest` that is N events, one per recipient, in one call.
   - Keep `confirmHandoff`'s retry-on-`placement_changed` safe: the failed attempt rolled back, so nothing is written twice.
6. **Tests (R5).**
   - Unit tests in `src/lib/notifications/notifications.test.ts` for each new builder: kind, entity, payload.
   - Unit tests in `src/server/devices/handoffs.test.ts` and `src/server/requests/*.test.ts` with a fake db: each path calls `writeNotifications` once with the expected events, and the no-op, duplicate-pending and refusal paths do not.
   - DB tests in `handoffs.db.test.ts` and the requests db test:
     - Each of the eight events writes one row for the right member and org.
     - A Manager+ fan-out writes one row per active Manager and Admin and none for the actor (test an actor who is a Manager, and an actor with no member row).
     - A deactivated Manager gets nothing; a plain User gets nothing.
     - A rolled-back transaction leaves no row and no signal.
     - A re-sent duplicate request writes no second set.
     - A second org with its own Managers is untouched.
   - Retention applies automatically through `writeNotifications`. One test that the new rows older than 30 days are skipped on read covers AC3.

## Risks

- **Role source (above)**. With option A, notifications for a newly promoted Manager are missing until their first request. Staleness should be documented as accepted, as D7 does for tokens.
- **Dead links.** A transfer recipient or a returned-device owner gets 404 from the device detail page if the entity is the device (D69). The entity choice in Recommendation 1 avoids this.
- **Fan-out and signals.** Fan-out is small, but each recipient gets one `pg_notify` per transaction. No new lock is taken. Deadlock risk comes only from adding member locks, so don't.
- **Payload strip.** `toNotificationDto` drops unknown keys, so new payload fields must be added there, or they vanish silently.
- **Stale work rows.** A cancelled or already-decided return, extension or seat request leaves a `work_*` row pointing at something no longer waiting. This is acceptable, but the copy should say "was requested", not "is waiting".
- **Take-back** has no spec event (DEV-09 only mentions a confirmed return). Notifying the previous owner is an addition that the spec does not require.

## Open questions

1. **Role source for Manager+** (option A, B or C above). Who decides, and is a `members` role snapshot migration approved? This blocks AC2.
2. **Entity choice for `device_transfer_waiting` and `device_return_confirmed`.** I recommend `device_handoff` + handoff id, so the bell falls back to the portal devices tab. Is that acceptable, or should the UI link table be refined instead?
3. **Take-back by an Admin** (DEV-09 direct return): should the former owner get `device_return_confirmed`? The spec says "my return was confirmed by an Admin", which a take-back is not. I lean to no notification, with a follow-up if Ming wants one.
4. **Payload fields for device and extension events.** Is a short device label plus an optional new expiry date wanted, or only generic text? This needs the UI copy and `NotificationPayload` to change.
5. **Cancelled `work_*` handling.** Should a cancelled or decided handoff or request retract the Manager+ rows, or stay as history? I recommend staying as history.
6. **Which of D125's roles counts as Manager+:** does the D86 super-admin grant (Admin in the token org only) need a row? No, because super-admins have no member row, so they get nothing.

Files read: `/home/user/simap/src/server/notifications/write.ts`, `/home/user/simap/src/lib/notifications/types.ts`, `/home/user/simap/src/lib/notifications/build.ts`, `/home/user/simap/src/server/devices/handoffs.ts`, `/home/user/simap/src/server/requests/requests.ts`, `/home/user/simap/src/ui/notifications/notifications-state.ts`, `/home/user/simap/db/migrations/20261120150000_init.sql`, `/home/user/simap/docs/spec-v1.md` (NTF-01, DEV-08 to DEV-10, REG-01/02), `/home/user/simap/work/decisions.md` (D125, D126).
