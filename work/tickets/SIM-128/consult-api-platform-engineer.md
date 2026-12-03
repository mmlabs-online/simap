## SIM-128 consult (api-platform-engineer): bulk device actions contract

Read-only consult. I read the ticket, spec DEV-01/07/09/14, the single-device routes (assignment, take-back, [id] DELETE, import), the export route and service, `devices.ts`, `handoffs.ts`, `tx.ts`, `with-auth.ts`, `notifications/write.ts` and `build.ts`, and the import service.

### Findings

1. **Gate pattern.** The single routes and the import route use `withAuth({tier:"user"})` and check the role inside the handler or service. The result is 422 `not_allowed` before any query (`/home/user/simap/src/app/api/devices/import/route.ts` is the model). `withAuth({tier:"admin"})` would answer 403 `forbidden`, which breaks the AC and R7, so do not use it. `/home/user/simap/src/app/api/devices/[id]/take-back/route.ts` uses `tier:"admin"` today, so a Manager gets 403 there. Bulk must not copy that.
2. **D86 audit.** `withAuth` writes the `access.super_admin` audit row for every non-GET before the handler runs. That also covers a POST export. It fails closed with 503 and is existing behavior.
3. **Existing error style.** Single routes answer a bad body with 400 `invalid_request`. The ticket AC asks for 422 on bad bulk bodies, so the new routes diverge on purpose. Use new codes rather than silently reusing the 400 code.
4. **Single-device services.**
   - `assignDevice` (`devices.ts:504`) runs in one `inTx`. It takes the member `for share`, then the device `for update`. Its refusals are `member_not_assignable` 422, `device_owned` 409, `handoff_pending` 409 and `not_found` 404. It writes audit `device.assign`, then a notification with `deviceImportAssigned(memberId, deviceId, 1)`. It is not reusable as is, because a bulk run would send one notification per device.
   - `deleteDevice` (`devices.ts:620`) locks the device row, checks for a pending handoff, and calls `decideDelete`. Refusals are `device_owned` 409, `device_placed` 409 and `handoff_pending` 409. It audits `device.delete`. In practice a placed device is always owned (DEV-03), so a "placed" device skips as `device_owned`. `device_placed` is effectively unreachable but cheap to keep.
   - `takeBack` (`handoffs.ts:752`) first reads `actorMemberId`. If the actor has no member row (a D86 or portal Admin), it answers 422 `not_allowed`. `takeBackOnce` uses `lockPlacement`, whose lock order is device read, then room `for share`, then seat `for update`, then device. A pending transfer or extension is cancelled with its own audit row. A pending return is refused with 409 `handoff_pending`. A `placement_changed` result is retried once. It writes audit `device.return_take_back`.
5. **Deferred trigger.** `devices_primary_owner_trg` is a constraint trigger, deferrable and initially deferred. It fires at COMMIT, and `inTx` maps its error after `withTx`. One big transaction with savepoints cannot skip a device whose deferred check fails at the end. The whole run would fail instead.
6. **Notification path.** `writeNotifications` drops rows where the recipient's `sub` equals the actor's `sub`, so a self-assign notifies nobody for free. `deviceImportAssigned(memberId, firstDeviceId, count)` already carries a count payload (D128/D129), so "N devices assigned to you" needs no new kind.
7. **Export.** `exportRows(pool, scope, "devices", cap)` has a fixed SQL with `where d.org_id = $1 order by lower(d.name), d.id limit $2`. It runs in a read-only repeatable-read transaction. The existing route is GET with `tier:"manager"`. `EXPORT_MAX_ROWS` is 10,000, so a 1,000-id selection never truncates.

### Recommendations

**R-1 Route shape.** Use four POST routes, not one route with an `action` field:
- `POST /api/devices/bulk/assign`
- `POST /api/devices/bulk/take-back`
- `POST /api/devices/bulk/delete`
- `POST /api/devices/bulk/export`

Reasons:
- They match the existing sub-resource naming.
- Each has its own validator, because only assign takes `memberId`, `note` and `expiresOn`.
- Route-level audit and rate rules stay per action.
- Bulk delete must be a POST, because DELETE with a body is unreliable.
- Export must be a POST, because 1,000 UUIDs make a URL of about 37 KB.

The static `bulk` segment beats `[id]`, and `[id]` returns 404 for non-UUIDs anyway. Add `export const dynamic = "force-dynamic"` and `Cache-Control: no-store` to all four.

**R-2 Handler order (R7).**
1. `if (ctx.tier !== "admin") return apiError(422,"not_allowed")`. Use a shared `canBulk` in `src/lib/devices/rules.ts`. D86 super-admin already resolves to tier admin.
2. Get the pool, else 503.
3. Read and validate the body.
4. Run the service.

No query or body read happens before the gate. For take-back, do the `actorMemberId` check up front and refuse the whole request with 422 `not_allowed` if the actor has no member row. Do this before any write.

**R-3 Request bodies.** Validator in `src/lib/validate/device-bulk.ts` (pure lib). Camel case, as the existing DTOs use.
- All actions take `{ "ids": ["<uuid>", ...] }`.
- Assign also takes `memberId` (uuid), optional `note` (at most 500 characters) and optional `expiresOn` (`YYYY-MM-DD`, not in the past, UTC+7 today). Reuse `validateAssign`'s field rules and `todayUtc7`. Do not copy them.
- Reject unknown keys.
- `ids` must be 1 to 1,000 raw entries, each a canonical UUID via `isCanonicalUuid`. Check the length before deduping.
- A malformed UUID makes the whole request invalid. Only well-formed but unknown or other-org ids are skipped (`not_found`).
- Duplicate ids are deduped silently, keeping first-seen order. Return `requested` as the unique count.

**R-4 Request-level errors.** Nothing is written for any of these.

| Status | Code | When |
|---|---|---|
| 422 | `not_allowed` | not an Admin (and, for take-back, an actor with no member row) |
| 422 | `invalid_request` | malformed JSON or body, bad field, unknown key |
| 422 | `bulk_empty` | empty `ids` |
| 422 | `bulk_too_many` | more than 1,000 `ids` |
| 422 | `member_not_assignable` | assign target is unknown, inactive or in another org (checked once, before the loop) |
| 503 | `unavailable` | no pool, or statement timeout |

Use the existing `readJson` and cap the body size. About 1,000 UUIDs is roughly 40 KB. A cap of about 64 KB is plenty, with 413 or 422 `invalid_request` beyond it. If `readJson` fails on a stream-read error, I would answer 422 `invalid_request`, since the AC treats a malformed body as 422. Import answers 400 for a read failure, so Open question 1 covers it.

**R-5 Response (assign, take-back, delete).** Status is always 200 when the request was valid, even if everything was skipped. Do not use 207. Per-item failures are normal results here.

```json
{
  "action": "assign",
  "requested": 3,
  "done": [{ "id": "..." }],
  "skipped": [{ "id": "...", "code": "device_owned" }]
}
```

- `done` and `skipped` keep request order. `done.length + skipped.length === requested`.
- Skip `code` is a stable machine code, reusing the single-device code vocabulary, so no new strings except `busy`:
  - `not_found`: unknown or other-org id. It is indistinguishable by design (SYS-01).
  - `device_owned`: assign, or delete of an owned or placed device.
  - `device_unowned`: take-back of an inventory device.
  - `handoff_pending`: assign or delete with a pending handoff, or take-back with a pending return.
  - `device_placed`: delete, kept for completeness.
  - `placement_changed`: take-back lost the retry race.
  - `busy`: lock timeout, see R-8.
- Every `Refusal` from the single-device core maps to a skip with `code = refusal.code`. Keep the HTTP `status` out of the item.
- Optionally add `inventoryNumber` to items for the UI (SIM-128.1). It is not needed for the contract.
- `Cache-Control: no-store`.

**R-6 Reuse (service layer).** Add `src/server/devices/bulk.ts` (starts with `import "server-only"`). Refactor the single services in `devices.ts` and `handoffs.ts` so the bulk path and single path share one core. Do not copy SQL.
- Extract `assignCore(c, scope, actorSub, deviceId, v)` from `assignDevice`. It contains the owner and pending checks, the update and the audit, with no notification and no reload. `assignDevice` becomes core, then its own notification, then reload. Single-device behavior stays byte-identical, and `devices.test.ts` and `devices.db.test.ts` guard it.
- Export `takeBackOnce` from `handoffs.ts` (it is already per-device). It returns a `DeviceDto` via `reload`, which is wasteful for 1,000 devices. Either add a `{ reload: false }` option or split out `takeBackCore` returning the id. Prefer the split.
- `deleteDevice` can be called as is: `deleteDevice(pool, scope, sub, "admin", id)`. It already returns `Result<null>` per device.
- Do not add a bulk-specific audit action. The same rows are written as the single path (`device.assign`, `device.return_take_back` plus any cancel row, `device.delete`). Do not change their meta (SYS-03 parity). See Open question 2.

**R-7 Transaction and lock strategy.** Per-device transactions, run sequentially, for all three write actions. The reasons:
- Deferred-trigger failures stay isolated (finding 5).
- The proven lock orders (member share then device for assign, `lockPlacement` for take-back) are untouched. A 1,000-device transaction holding seat, room and device locks would risk deadlocks against `rooms.ts` flows.
- Every skip is a clean rollback, and locks are held for milliseconds.

Process the ids in sorted order for lock determinism if any step ever holds more than one device. Return the lists in request order. Sorting adds little here, because each transaction holds only one device, but it is cheap.

For assign:
- Check the member once before the loop, through a small read that does `for share` inside a transaction (the same `member_not_assignable` rule). Each per-device transaction still re-checks and `for share` locks the member, as `assignDevice` does today. A member deactivated mid-run then turns the remaining devices into skips with `member_not_assignable`. That is acceptable, but make the code a skip reason (not a whole-request error) once the run has started. Alternatively abort the loop at the first `member_not_assignable`. I prefer aborting and returning the partial result. Say so in the plan.
- Set `set_config('lock_timeout','5000',true)` and a statement timeout per device transaction, like `IMPORT_TX_LIMITS`. Map a lock timeout to a skip `busy`, and a statement timeout to a 503 after a partial result. Document that a 503 on a bulk run can mean partial writes. A retry is safe, because already-done devices come back as skipped (`device_owned`, `not_found` or `device_unowned`), so the action is idempotent in effect.
- Add an overall time budget (for example 25 s). If it is exceeded, stop and return the rest as skipped with `busy`, so the response is never lost to a proxy timeout. 1,000 sequential single-device transactions are probably 3 to 10 s, but verify this in the DB test.

**R-8 Notification grouping (SIM-127).** After the assign loop, if `done.length > 0`, call `writeNotifications(c, scope, actorSub, [deviceImportAssigned(memberId, firstDoneId, done.length)])` once, in its own small transaction. The recipient filter already drops the self-assign case. Do not call the single path's notification per device. Take-back and delete send no notification, because the single paths don't either (the take-back path has none today; the SIM-093.3 return-confirmed notice is for a confirmed return, not an Admin take-back).

The cost of per-device transactions is a failure window: devices are assigned but the notification transaction fails, so the recipient gets no notice. Log it and still return 200 with the done list. This is rare and low impact. If Ming wants strict atomicity, the alternative is one transaction with savepoints plus `set constraints all immediate`, at the cost of long locks. I do not recommend it. See Open question 3.

**R-9 Export selected.**
- `POST /api/devices/bulk/export` with `{ "ids": [...] }` and the same validation and Admin gate.
- Extend `exportRows` with an optional `ids` filter for the `devices` kind only. Do not duplicate the SQL. The simplest change is a `filter` field on `Spec`, for example `and d.id = any($3::uuid[])`, bound only when ids are given.
- Keep the same repeatable-read read-only snapshot, the same columns, the same order (`lower(d.name), d.id`) and `toCsv` (BOM and CRLF). Reuse `exportFilename("devices", now)`, and keep `X-Content-Type-Options: nosniff`.
- Unknown or other-org ids are dropped silently, since a CSV cannot carry a skip list. Add an `X-Export-Skipped: <n>` header with the count of requested ids not found. This is optional but cheap, and the UI can use it.
- It is read-only, so there is no audit row. Note that a D86 super-admin POST still gets the `access.super_admin` row from `withAuth`, which is existing behavior.

**R-10 Tests.**
- Unit: the validator (empty, more than 1,000, non-UUID, duplicate, unknown key, bad note or expiry), the Admin gate for each route (Manager and User get 422 `not_allowed` and `getPool` is never called), and the skip mapping (each `Refusal` becomes the right code and order is kept).
- Route-level: `withAuth` mark test for the four new routes (the existing tests check this).
- DB (`pnpm test:db`):
  - A mixed selection (valid, owned, pending handoff, unknown, other-org) writes only the valid devices, with audit rows matching the single action's actions and meta.
  - Take-back of a placed device with a pending transfer cancels the handoff and releases the seat.
  - Assign gives exactly one notification with `count = N`, and none on self-assign.
  - Export contains only the selected org devices.
- `check:layers`: the new `server/devices/bulk.ts` must start with `import "server-only"`. The validator lives in `src/lib/validate/`.

### Risks

- **Partial application on infrastructure failure.** Per-device transactions mean a 503 or 500 mid-run leaves some devices done. Retry is safe, but the contract and the UI (SIM-128.1) must say so.
- **Refactor regression.** Extracting `assignCore` and `takeBackCore` touches shared single-device paths (High-risk review focus: audit meta and lock order must be unchanged). The existing DB tests are the guard.
- **Lock contention.** A 1,000-device run in a busy org competes with seat moves. The sequential short transactions and the `busy` skip bound this.
- **Notification window.** See R-8.
- **Other-org ids.** They must come back as `not_found`, the same as unknown ids. Do not use a distinct code that would leak existence (R6, SYS-01).
- **Skipped counts as an info side channel.** Per-device `device_owned` reveals only same-org data to an Admin, which is fine.
- **Export size.** The response is built in memory. 1,000 rows is fine.

### Open questions

1. **Unreadable body.** Should a stream-read failure be 422 `invalid_request` (the AC) or 400 as the import route answers? I recommend 422, but it is the planner's call.
2. **Audit meta marker.** Should the audit meta carry a `bulk: true` marker or a shared `bulkId`? The AC says "same audit row(s)", so I recommend no change. A marker would help support, and it is additive (meta only), but it is a decision for Ming or the planner.
3. **Notification atomicity.** Is the small notification-loss window (R-8) acceptable, or does Ming want strict one-transaction atomicity for assign?
4. **Mid-run `member_not_assignable`.** Abort the loop and return the partial result (my pick), or record it as a skip for each remaining device?
5. **Time budget.** What is the budget for a 1,000-device run, and should the response include a `truncated`/`remaining` flag instead of marking the rest as `busy`?
6. **Export skip header.** Is `X-Export-Skipped` wanted, or should the response match the plain DSH-02 headers exactly?
7. **Spec edit.** DEV-14 does not name the skip codes or the 422 body codes (`bulk_empty`, `bulk_too_many`, `invalid_request`). The plan should add them to `docs/spec-v1.md` DEV-14, or accept that the codes live in the plan and tests only.

Files referenced:
- /home/user/simap/work/tickets/SIM-128/ticket.md
- /home/user/simap/src/server/devices/devices.ts
- /home/user/simap/src/server/devices/handoffs.ts
- /home/user/simap/src/server/devices/tx.ts
- /home/user/simap/src/server/devices/import.ts
- /home/user/simap/src/server/export/export.ts
- /home/user/simap/src/server/notifications/write.ts
- /home/user/simap/src/lib/notifications/build.ts
- /home/user/simap/src/server/http/with-auth.ts
- /home/user/simap/src/app/api/devices/import/route.ts
- /home/user/simap/src/app/api/devices/[id]/assignment/route.ts
- /home/user/simap/src/app/api/devices/[id]/take-back/route.ts
- /home/user/simap/src/app/api/devices/[id]/route.ts
- /home/user/simap/src/app/api/export/[kind]/route.ts
