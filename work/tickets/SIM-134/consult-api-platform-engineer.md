# SIM-134 consult — api-platform-engineer

SIM-134 consult (read-only; I read the files below and ran no commands). Findings first, then recommendations, risks and open questions.

## Findings

1. **SIM-128 pattern is reusable as is.**
   - `deviceStep` in `src/server/devices/bulk.ts` runs one tx per device with statement and lock timeouts. It supports `stopOn` and `retry`.
   - `runBulk` and `BulkReport` live in `src/lib/devices/bulk.ts`. The `BulkAction` union is `"assign" | "take_back" | "delete"`; it needs new members.
   - `validateBulkIds` and `validateBulkAssign` in `src/lib/validate/device-bulk.ts` show how to split `{ids, ...rest}` and reuse the single-action validator.
   - The existing routes in `src/app/api/devices/bulk/*/route.ts` use `withAuth({tier:"user"})`, then a domain check, then `readJson(req, BULK_BODY_MAX_BYTES)`. Bad input returns 422 `invalid_request`, `bulk_empty` or `bulk_too_many`.

2. **Only take-back and assign have a reusable "Locked" core.** `takeBackLocked` and `assignLocked` run on the caller's tx. The three holder actions need the same refactor:
   - `startTransfer` and `startReturn` (`handoffs.ts` lines 146-275) open their own `inTx` and end with `loadOne`.
   - `placeDevice` (`devices.ts` lines 272-396) opens its own `inTx` and ends with `reload`.
   - Extract `startTransferLocked`, `startReturnLocked` and `placeDeviceLocked` as `(c, scope, actorSub, tier, deviceId, v, opts) => Promise<void>` (return the handoff id if useful). The single functions become `inTx` + core + `loadOne`/`reload`. This keeps the audit row and the writes identical to the single action (acceptance criteria 2, SYS-03).

3. **"Held by me" can come from the existing single-action logic.** `hiddenFromActor(tier, ownerId, me)` returns not-found for a User on a device they do not own. `decideTransferStart`, `decideReturnStart` and `canPlace` let Manager+ act on devices they do not hold. If the cores are called with effective tier `"user"` for every caller, all tiers get the same rules:
   - a non-held device becomes `not_found`, so it is indistinguishable from an unknown id (SIM-051);
   - Manager and Admin cannot bulk-touch other people's devices;
   - `decidePlacement` returns `seat_not_yours` unless the target seat's occupant is the caller, for every tier.
   - Check `hiddenFromActor` in `src/lib/devices/visibility.ts` to confirm. The route wrapper stays `{tier:"user"}`, and there is no `canBulk` gate.
   - The DTO reload is not used in bulk, so passing `"user"` as the tier has no side effect.

4. **Single-action refusal codes (these become skip reasons).**

| Action | Codes |
|---|---|
| Transfer | `not_found`, `device_unowned`, `invalid_recipient`, `member_not_assignable`, `handoff_pending` |
| Return | `not_found`, `device_unowned`, `handoff_pending` |
| Place | `not_found`, `room_disabled`, `seat_not_yours`, `placement_changed`, `seat_has_primary`, `owner_not_occupant`, `seat_has_no_occupant` |

   - `invalid_recipient` and `member_not_assignable` are 422 in the single action.
   - A same-seat, same-role placement is a `noop` and returns 200 with no audit row.
   - There is no overdue refusal in the single transfer, return or place code (`grep` of `rules.ts` found nothing). Follow the single actions: do not skip overdue devices. The ticket's "overdue rules" skip reason does not exist.

5. **Placement needs `expectedSeatId`.** `decidePlacement` returns `placement_changed` unless `current.seatId === expectedSeatId`. A bulk caller has no per-device expected seat. `placeDevice` already reads `seat_id` unlocked, locks, re-reads, and refuses `placement_changed` if it moved. For bulk, set `expectedSeatId` to that fresh read, and pass `retry:"placement_changed"` to `deviceStep` as take-back does.

6. **Notifications today.**
   - `startTransfer` writes `transferWaiting(to, handoffId)`, one per handoff, inside the tx.
   - `startReturn` writes `workDeviceReturn(managerRecipientIds, deviceId)`, one per Manager+ per device, inside the tx.
   - `bulkAssign` writes one batch event after the loop (`deviceImportAssigned` with a `count` payload), best-effort in its own `withTx`.

7. **Spec and decisions.** The last decision is D144, so the next is **D145**. POR-03 (spec line 855) lists only per-device actions, so amend it. DEV-14 (line 536) says "Admin only", so add a cross-reference. Add a change-log row near spec line 1883.

8. **`src/app/api/me/devices/` does not exist.** My-devices is `src/app/api/devices/mine/route.ts`. `/api/devices/bulk/*` is Admin-oriented (`canBulk`).

## Recommendations

1. **Routes.** Put them next to `mine`, so they are not confused with the Admin-only bulk routes and do not collide with `[id]`:
   - `POST /api/devices/mine/bulk/return`
   - `POST /api/devices/mine/bulk/transfer`
   - `POST /api/devices/mine/bulk/placement`

   Use `withAuth({tier:"user"})`, no `canBulk`, and `readJson(req, BULK_BODY_MAX_BYTES)`. The response is the same `BulkReport` JSON, with `Cache-Control: no-store`. This keeps SIM-134.1 simple.

2. **`BulkAction`.** Add `"return" | "transfer" | "place"`. Keep `take_back` distinct, because it is the Admin DEV-09 take-back. `BulkReport` is unchanged.

3. **Validators in `device-bulk.ts`.** Follow the `validateBulkAssign` pattern:
   - `validateBulkReturn`: `{ids, note?}`, reusing `validateHandoffStart` with `kind` injected.
   - `validateBulkTransfer`: `{ids, toMemberId, note?}`.
   - `validateBulkPlace`: `{ids, seatId|null, role}`, reusing `validatePlacementPut` with a dummy `expectedSeatId`.
   - Return 422 for validation, as SIM-128 does (the single actions use 400). Keep the same `ids()` helper so counting (before dedupe) and the 1,000 limit are identical.

4. **Service functions in `bulk.ts`.** The shapes are `bulkReturn(pool, scope, sub, ids, v)`, `bulkTransfer(...)` and `bulkPlace(...)`, all using `deviceStep` with the effective tier `"user"`. In each, first check `actorMemberId(...) !== null`; if it is null, return 422 `not_allowed`.
   - **Transfer.** One up-front read of the recipient, as in `bulkAssign`:
     - Return 422 `invalid_recipient` when the recipient is the caller. The whole request is refused, since every selected device is held by the caller.
     - Return 422 `member_not_assignable` when the recipient is not active.
     - Keep `stopOn:"member_not_assignable"` for the race where the recipient is deactivated mid-batch.
   - **Place.**
     - Whole-request 422 up front when the seat does not exist (or is in another org), when its occupant is not the caller (`seat_not_yours`), or when the room is disabled (`room_disabled`).
     - Re-check per device inside the lock; the core already does.
     - When `seatId` is null, no seat checks apply, and the target is "in my inventory" (role `secondary`).
     - With role `primary`, at most one device succeeds. The rest skip `seat_has_primary`. Document this.
     - A noop (already there) counts as done. This matches the single action's 200. Add no audit row and no extra code.
   - **Order inside the core.** Ownership comes before the pending check, so `handoff_pending` is only ever reported for devices the caller holds.

5. **Notification count.** My recommendation is **per batch**, to avoid up to 1,000 rows to one recipient or to every Manager+.
   - Add a `notify:false` option to the extracted cores.
   - After the loop, write one best-effort event in a separate tx, like `bulkAssign`. A failure is logged and ignored. The recipient and Managers still see the pending items in the DEV-08/DEV-09 lists and the nav badge.
   - Cost: new builder(s) with a `count` payload and copy, possibly a new notification kind. Check whether `notification kind` is DB-constrained, which would need an R2 migration, and whether the renderer can show a count.
   - Fallback if that cost is not wanted: per device, reusing the core as is. It is the simplest and the most "exactly as the single action". It is spammy and the batch cap bounds it at 1,000 rows. Put the choice in D145.

6. **Docs.**
   - `work/decisions.md`: add D145 covering holder bulk actions, the routes, the "effective user tier" rule, the notification choice, and noop = done.
   - Spec: amend POR-03 with a bulk bullet, add a DEV-14 cross-reference, and add a change-log row.

7. **Tests (R5).**
   - Unit: the three validators (empty, over 1,000, bad uuid, extra key, dedupe), and the `BulkReport` shape.
   - DB, per action:
     - held, done;
     - another member's device, skipped `not_found`, with no audit row and no handoff;
     - unknown id, skipped `not_found`;
     - pending handoff, skipped `handoff_pending`;
     - an unowned device (not in my devices, so skipped as `not_found`);
     - a mixed selection;
     - rollback of a single device on failure;
     - a Manager and an Admin caller proving they only touch their own devices;
     - transfer: to self (422), to an inactive member (422), recipient deactivated mid-batch;
     - place: seat not occupied by the caller (422), a disabled room, `seat_has_primary` on the second primary, a noop, and unplace.

## Risks

- A wrong tier mapping would let Manager+ act on others' devices. Cover it with the Manager/Admin DB tests above.
- If a skip code for a non-held device differs from the unknown-id code, the response reveals that the device exists in another member's hands (SIM-051). Use `not_found` for both.
- R7: all the checks above are domain 409/422, and the wrapper `withAuth` must be the only source of 401/403. Do the actor-member check as 422 `not_allowed`, before any write.
- Lock ordering. Place takes rooms (share) then seats then the device. Transfer takes the member (share) then the device. Per-device txs keep these separate, so there is no deadlock. Do not batch several devices in one tx.
- The 25 s `BULK_BUDGET_MS` can leave tail ids skipped `busy` on 1,000 devices. Pre-existing and acceptable.
- The best-effort batch notification can fail silently (see recommendation 5).

## Open questions

1. Notification granularity: per batch (needs new builders and copy, maybe a kind and migration) or per device. This is the plan's call per the ticket; I recommend per batch.
2. Whole-request 422 code for an unknown seat: the single placement returns 404 `not_found`. Use 422 `not_found`, or add `seat_not_found`? `ApiErrorCode` is a closed set, so check `src/lib/api-errors` or similar.
3. Should an already-in-place device be reported done (my recommendation, as the single action 200s) or skipped with something like `already_there`?
4. Whether the `/api/devices/mine/bulk/*` path is acceptable, or Ming prefers `/api/me/devices/bulk/*` as the ticket suggests. Neither exists today.

Files read: `/home/user/simap/work/tickets/SIM-134/ticket.md`, `/home/user/simap/src/server/devices/bulk.ts`, `/home/user/simap/src/server/devices/handoffs.ts`, `/home/user/simap/src/server/devices/devices.ts`, `/home/user/simap/src/lib/devices/bulk.ts`, `/home/user/simap/src/lib/devices/handoff-rules.ts`, `/home/user/simap/src/lib/devices/rules.ts`, `/home/user/simap/src/lib/validate/device-bulk.ts`, `/home/user/simap/src/lib/validate/device.ts`, `/home/user/simap/src/lib/notifications/build.ts`, `/home/user/simap/src/app/api/devices/bulk/take-back/route.ts`, `/home/user/simap/src/app/api/devices/[id]/placement/route.ts`, `/home/user/simap/docs/spec-v1.md` (DEV-14, POR-03), `/home/user/simap/work/decisions.md`.
