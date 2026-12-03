Status: READY

# Plan — SIM-127: Notify the member on a manual device assign (DEV-07)

> Fast lane, no consult. **Decision: reuse `device_import_assigned` with `count: 1`. No new kind, no migration, no High
> path.** The gate stays `none`. Slice size: about 15 production lines plus about 90 test lines.

## Scope summary
- `docs/spec-v1.md` DEV-07 (l.435-436): "The member gets an NTF-01 in-app notification for the assign, unless they assigned it to themselves (D129, answers OQ-95)."
- NTF-01 Devices bullet (l.1025-1028): "... devices were assigned to me by a CSV import (DEV-13, D128: one notification per member per import, "N devices assigned to you", linking to My devices); a device was assigned to me from the org inventory by someone else (DEV-07, D129)."
- Ticket scope: "The DEV-07 assign path writes one NTF-01 notification for the receiving member in the same transaction, linking to My devices."
- Ticket AC4: "Reuses the notification kind added by SIM-126 if it fits; no new migration unless the plan shows one is needed."
- `writeNotifications` (`src/server/notifications/write.ts:17-45`) already drops a row whose recipient has the actor's `sub` (`m.sub <> $2`), so self-assign is excluded by the existing helper. It also scopes recipients by org through `members` (R6).

## Does the existing kind fit? (decision)
Reuse. Evidence:
- Link: `notificationHref` maps `device_import_assigned` to `portalTabHref(PORTAL, "devices")` (`src/ui/notifications/notifications-state.ts:41`). That is "My devices", which is exactly what the ticket asks for.
- Text: `src/ui/copy/notifications.ts:56-61` already renders `count === 1` as "1 device was assigned to you." The sentence has no word "import" in it, so it is correct for a manual assign.
- Payload and DTO: `{count}` is already allowed (`types.ts`, `toNotificationDto` keeps a positive integer `count`). Entity is `device` with the device id (`deviceImportAssigned`, `build.ts:143-155`).
- Schema: `notifications_kind_check` already accepts the kind (`db/migrations/20261204090000_notification_device_import.sql`). `entity_type 'device'` is already allowed. **No migration, so no High path and no plan-approval gate.**
- Cost of reusing: the kind name says "import", though it now also covers manual assigns. This is only a name. Renaming it needs a migration (drop and re-add the check, plus data rewrite) and is not worth it. The follow-up below records the option.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Assigning an org-inventory device to another member creates exactly one notification for that member, in the same transaction. | `devices.db.test.ts` › "assign by another actor writes exactly one device_import_assigned notification {count:1} for the member, entity = the device" (counts rows; asserts kind, entity_type, entity_id, payload). Reviewer reads that the `writeNotifications` call is inside the `inTx` callback of `assignDevice`. |
| 1b | Same transaction (a rollback leaves none). | › "a failing assign leaves no notification" is covered by AC3 cases; reviewer reads that `writeNotifications` is the last statement before `reload`, after `writeAudit`, so a later throw rolls both back. |
| 2 | Self-assign creates no notification. | › "self-assign (actor sub = the receiving member's sub) writes the device.assign audit row and no notification" |
| 3 | A refused assign (owned device, inactive member, other org) creates no notification. | › "refused assigns write no notification: owned device (409 device_owned), inactive member (422 member_not_assignable), user tier (422 not_allowed), pending handoff (409), unknown/other-org device (404)" |
| 4 | Reuses the existing kind; no migration. | Reviewer checks the diff has no file under `db/migrations/**` and no change to `NOTIFICATION_KINDS`. |

## Ming verification after merge
None. (After merge Ming can assign a device to another member in the hosted app and see the bell entry link to My devices.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/devices/devices.ts` | In `assignDevice` (l.501-556): import `deviceImportAssigned` and `writeNotifications`; after the `writeAudit` call (l.542-553) add `await writeNotifications(c, scope, actorSub, [deviceImportAssigned(v.memberId, deviceId, 1)]);` before `return reload(...)`. Update the doc comment (l.497-500) with one line about the notification. | DEV-07 notification | no |
| `src/lib/notifications/build.ts` | Doc comment of `deviceImportAssigned` (l.142): say that `count` 1 is also used for a manual DEV-07 assign (D129). No code change. | Avoid a misleading comment | no |
| `src/server/devices/devices.db.test.ts` | Add the three cases to `describe("devices (db): assign and holding")` (l.630-836), reusing `world()`, `subOf`, `inventoryDevice`. | R5 | no |

Not touched: `types.ts`, `src/ui/**`, `db/migrations/**`, `scripts/schema-check.mjs`. The ticket's technical notes list `src/server/notifications/write.ts` and `src/lib/notifications/types.ts`. Neither needs a change.

## Data model / migration
None. No schema change.

## API contract
None. `PUT/POST /api/devices/[id]/assignment` keeps its request, response and codes (`src/app/api/devices/[id]/assignment/route.ts`). The notification is a side effect inside the transaction. Every refusal throws before `writeNotifications`, so R7 holds (no 401/403 after a write).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/devices/devices.db.test.ts` › "assign by another actor writes exactly one device_import_assigned notification {count:1} for the member, entity = the device" | AC1: actor `subOf(w.z)`, receiver `w.x`; select from `notifications` where `org_id` and `member_id`; one row; payload `{count: 1}`; also assert no row for the actor's member and `pg_notify` is not needed |
| › "self-assign (actor sub = the receiving member's sub) writes the device.assign audit row and no notification" | AC2 (actor `subOf(w.x)`, member `w.x`) |
| › "refused assigns write no notification: owned device, inactive member, user tier, pending handoff, unknown device" | AC3 (reuse the setups of the existing refusal tests at l.683-800; `select count(*) from notifications` is 0 after each) |
| Existing unit tests for the kind (`notifications.test.ts` › "deviceImportAssigned …", `notifications-state.test.ts` › "device_import_assigned links to the portal devices tab") | Unchanged; they already cover the builder, link and copy that this ticket reuses |

Add a copy check only if one is missing: `p.count === 1` text is already asserted by the "every kind has text" iteration. No new unit test is needed beyond the DB cases (the ticket's "unit: notification payload" is covered by the existing builder test with `count 3`; add one `deviceImportAssigned(M, E, 1)` assertion in `src/lib/notifications/notifications.test.ts` if the implementer wants the count-1 payload pinned. This file is then also in scope, `no` High path).

## Approach
1. In `assignDevice`, call `writeNotifications` last inside the `inTx` callback, after `writeAudit`, with one event from `deviceImportAssigned(v.memberId, deviceId, 1)`. Pass `actorSub` so `writeNotifications` drops a self-assign by `sub` (a Manager or Admin who is also the receiver). `now` defaults to `new Date()`.
2. The recipient row is joined through `members` of the scope org (R6), and the member was already checked `active` and locked `for share` earlier in the same transaction, so no extra query is needed.
3. Lock order is unchanged (member `for share`, then device `for update`). `writeNotifications` takes no member, room, seat or device lock (see its doc comment).
4. Rules: R1 (server-to-lib import via `@/`), R2 (no schema change), R6, R7 (the notification is written only after all refusals have passed), R3 (no new env).
5. Run Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, and `pnpm test:db`.

## Specialist input used
None (fast lane).

## Assumptions
- A1: a manual assign by an Admin or Manager sends the generic "1 device was assigned to you." text. The spec does not ask for the assigner's name or the device name, so none is added (R4).
- A2: `count: 1` is stored in the payload, because `toNotificationDto` already drops a missing `count` and the copy handles both.
- A3: notification order: one `device.assign` audit row and one notification per assign, both in the same transaction. Audit comes first, notification last, as `writeNotifications` requires.
- A4: **SIM-128 (bulk device actions, BACKLOG, depends on this ticket).** The bulk assign will loop over `assignDevice`-like logic or call a shared helper. If it assigns N devices to one member in one action, SIM-128 should decide whether to write one notification per device (count 1 each) or one per member with `count: N`, as DEV-13 does. SIM-127 pins only the single-assign case. SIM-128 should start from this merged state and reuse `deviceImportAssigned(memberId, firstDeviceId, count)`, which already supports `count > 1`. Nothing in this plan blocks either choice. The spec (NTF-01 Devices bullet) says only "a device was assigned to me from the org inventory by someone else".
- Hotspots: `src/server/devices/devices.ts` and `devices.db.test.ts` are also edited by SIM-128 (BACKLOG, not yet started). No ticket in `IN_PROGRESS`, `REVIEW` or `DONE` besides this one touches them (SIM-126.1 is merged).

## Blocking questions
None.

## Split proposal
None.

## Follow-ups (not in this ticket, R4)
- The kind name `device_import_assigned` is now slightly off for manual assigns. A rename to e.g. `device_assigned` needs a forward-only migration (expand: accept both, write the new one; later contract) and is a High path. Raise it only if Ming wants the name to match. It is not needed for correct behaviour.
