Status: READY

# Plan — SIM-134: Bulk device actions API for the holder: return, transfer, place / move / unplace

## Scope summary
- `docs/spec-v1.md` POR-03 My devices (line 858): "Per device, the owner actions that already exist: move / place at a
  seat or back to my inventory (DEV-03 to DEV-05), transfer to a member (DEV-08), return to the org inventory (DEV-09)
  … Each action shows only when the rules allow it (e.g. none while a handoff is pending, except cancel)."
- `docs/spec-v1.md` DEV-14 (lines 536-555), the bulk pattern reused: "at most 1,000 devices per action"; "Skip invalid
  devices … skipped with a reason; the action applies to every other device. The response lists done and skipped
  devices (id, reason)"; "Each device is written as its own single-device action would write it (… audit row per
  device, SYS-03); every query is org-scoped (R6); domain refusals are 409/422, never 401/403 (R7)."
- Ticket: "New bulk route handlers for every tier (User, Manager, Admin), acting only on devices **the caller
  holds**": Return (pending until an Admin confirms, DEV-09), Transfer to one active member with one optional note
  (pending until the recipient confirms, DEV-08), Place / move / unplace at one seat the caller occupies or back to
  "in my inventory" (DEV-03 to DEV-05). "Same mechanics as SIM-128: at most 1,000 ids, one transaction per device
  written exactly as its single action, invalid devices skipped with a reason … response lists done and skipped."
- Ticket: "The plan records a new decision (next free D-number) and amends POR-03 (and DEV-14 if needed)." Last
  decision is D144 (`work/decisions.md` line 151), so this ticket adds **D145**.
- Out of scope (ticket): UI (SIM-134.1), bulk extension, changing who confirms, Admin DEV-14 bulk.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only devices the caller holds are acted on; any other selected device is skipped and never touched; a device in another member's hands is indistinguishable from an unknown id (SIM-051) | `bulk.db.test.ts` › "holder return/transfer/place: another member's device and an unknown id are both skipped not_found; no handoff, audit or notification row for them"; `bulk.server.test.ts` › "holder cores always run with tier user" (Manager/Admin callers cannot reach other people's devices) |
| 2 | Each done device ends in exactly the state of its single action (pending return, pending transfer, placement) with the same audit row (SYS-03) | DB tests check `device_handoffs` row (kind, from, to, requested_by, note, status pending), `audit_log` action `device.return_start` / `device.transfer_start` / `device.place|move|return` with the same meta keys as the single action; existing `handoffs.db.test.ts` and `devices.db.test.ts` still pass after the core extraction (proves the single path is unchanged) |
| 3 | Transfer to an inactive member / to oneself, place at a seat the caller does not occupy: whole request 422 for a bad target; per-device skip for per-device reasons | `bulk.db.test.ts` › transfer to self 422 `invalid_recipient`, to inactive 422 `member_not_assignable`, seat occupied by someone else 422 `seat_not_yours`, disabled room 422 `room_disabled`, unknown seat 422 `not_found` — each with zero writes; per-device `handoff_pending`, `seat_has_primary` skips |
| 4 | Every query org-scoped (R6); 401/403 only from the wrapper, domain refusals 409/422 (R7) | Code review: every SQL goes through `orgQuery` with `org_id = $1`; routes use `withAuth({tier:"user"})` and return only 422/503/200; route test › "no 401/403 from the handler; actor without member row is 422 not_allowed"; DB test › other-org device id is skipped `not_found` |
| 5 | At most 1,000 ids; body capped as SIM-128 | `device-bulk.test.ts` › 1,001 ids → `bulk_too_many`, empty → `bulk_empty`; routes call `readJson(req, BULK_BODY_MAX_BYTES)`; route test › oversized/invalid JSON → 422 `invalid_request` |
| 6 | Unit and DB tests cover done/skipped for each action, a mixed selection, and a device held by someone else | Tests listed below; `pnpm test` and `pnpm test:db` green |

## Ming verification after merge
None (API only; SIM-134.1 adds the UI Ming will try).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/devices/handoffs.ts` | Extract `startTransferLocked` (from lines 154-209) and `startReturnLocked` (from lines 223-272) that run on the caller's tx and return `{ handoffId, me }`; `startTransfer` / `startReturn` become `inTx(core → loadOne)`. Query order, audit and notification writes unchanged | Bulk must write exactly as the single action (AC 2) | No |
| `src/server/devices/devices.ts` | Extract `placeDeviceLocked(c, scope, actorSub, tier, deviceId, v, opts?: { expectFirstRead?: boolean })` from lines 280-393 (returns void); `placeDevice` becomes `inTx(core → reload)`. With `expectFirstRead`, `expectedSeatId` := the unlocked first read `dev[0].seat_id` | Same as above; bulk has no per-device expected seat | No |
| `src/server/devices/bulk.ts` | Add `bulkReturn`, `bulkTransfer`, `bulkPlace` using `deviceStep` + the new cores with effective tier `"user"` | Holder bulk services | No |
| `src/lib/devices/bulk.ts` | `BulkAction` gains `"return" \| "transfer" \| "place"` | Report `action` field | No |
| `src/lib/validate/device-bulk.ts` | Add `validateBulkReturn`, `validateBulkTransfer`, `validateBulkPlace` (reuse `ids()`, `validateHandoffStart`, `validatePlacementPut`) | Boundary validation | No |
| `src/lib/devices/types.ts` | Add `BulkPlaceValue = Omit<PlacementPutValue, "expectedSeatId">` (only if not expressible inline) | Validator/service type | No |
| `src/app/api/devices/mine/bulk/return/route.ts` | New `POST` | API | No |
| `src/app/api/devices/mine/bulk/transfer/route.ts` | New `POST` | API | No |
| `src/app/api/devices/mine/bulk/placement/route.ts` | New `POST` | API | No |
| `src/app/api/devices/mine/bulk/mine-bulk-routes.test.ts` | New route tests (pattern: `src/app/api/devices/bulk/bulk-routes.test.ts`) | R5 | No |
| `src/lib/validate/device-bulk.test.ts` | Validator cases | R5 | No |
| `src/server/devices/bulk.server.test.ts` | Mocked-core unit cases for the three services | R5 | No |
| `src/server/devices/bulk.db.test.ts` | DB cases for the three services | R5 | No |
| `docs/spec-v1.md` | POR-03 bulk bullet (after line 861); DEV-14 cross-reference sentence (after line 539); change-log row inserted as the newest row (after line 1878) | Ticket asks for spec amendment | No |
| `work/decisions.md` | Add D145 row after line 151 | Ticket asks for a new decision | No |

No file matches a High path (`.github/risk-tiers.yml`: no migration, nothing under `src/server/http/**`, no auth file). Risk tier: Medium.

## Data model / migration
None. Notification kinds are constrained in the DB (`notifications_kind_check`, see `db/migrations/20261204120000_notification_chat_mention.sql` line 5), so a per-batch notification kind would need a migration (High path). This plan avoids it by reusing the existing per-device notifications (see Assumptions A1).

## API contract
All three: `withAuth({ tier: "user" })` (every tier), no `canBulk` gate, body read with `readJson(req, BULK_BODY_MAX_BYTES)`, response `200` `BulkReport` JSON `{ action, requested, done: [{id}], skipped: [{id, code}] }` with `Cache-Control: no-store`. `requested` = deduped id count (as SIM-128).

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/devices/mine/bulk/return` | `{ ids: uuid[1..1000], note?: string\|null }` | `BulkReport` (`action: "return"`) | 200; 422 `invalid_request` / `bulk_empty` / `bulk_too_many` / `not_allowed` (no member row); 503 `unavailable` | any member; acts only on devices the caller holds |
| POST | `/api/devices/mine/bulk/transfer` | `{ ids, toMemberId: uuid, note?: string\|null }` | `BulkReport` (`action: "transfer"`) | 200; 422 `invalid_request` / `bulk_empty` / `bulk_too_many` / `not_allowed` / `invalid_recipient` (recipient is the caller) / `member_not_assignable` (unknown or inactive recipient); 503 | same |
| POST | `/api/devices/mine/bulk/placement` | `{ ids, seatId: uuid\|null, role?: "primary"\|"secondary" }` (role required when `seatId` is set; must be absent or `secondary` when null, as `validatePlacementPut`) | `BulkReport` (`action: "place"`) | 200; 422 `invalid_request` / `bulk_empty` / `bulk_too_many` / `not_allowed` / `not_found` (unknown or other-org seat) / `room_disabled` / `seat_not_yours`; 503 | same |

Per-device skip codes (strings in `skipped[].code`): return — `not_found`, `handoff_pending`, `busy`; transfer — `not_found`, `handoff_pending`, `member_not_assignable` (stop: recipient deactivated mid-batch, rest skipped with it), `busy`; place — `not_found`, `placement_changed` (after one retry), `room_disabled` / `seat_not_yours` (only on a race after the up-front check), `seat_has_primary`, `busy`. A device not held by the caller (another member's, org inventory, other org, unknown) is always `not_found`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/device-bulk.test.ts` › "validateBulkReturn: ids + optional note; extra key (incl. kind) invalid; note too long invalid" | Validator, AC 5 |
| `device-bulk.test.ts` › "validateBulkTransfer: requires canonical toMemberId; note optional; extra key invalid" | Validator |
| `device-bulk.test.ts` › "validateBulkPlace: seatId uuid + role; seatId null → role secondary; expectedSeatId key invalid; bad role invalid" | Validator |
| `device-bulk.test.ts` › "holder validators: empty → bulk_empty, 1,001 → bulk_too_many (before dedupe), bad uuid → invalid_request, dedupe in first-seen order" | AC 5 |
| `src/lib/devices/bulk.test.ts` › (existing `runBulk` tests stay; add) "report action accepts return / transfer / place" only if a type-level check is useful; otherwise none | Report shape |
| `src/server/devices/bulk.server.test.ts` › "holder cores always run with tier user and the actor sub" | AC 1 (Manager/Admin cannot touch others' devices) |
| `bulk.server.test.ts` › "bulkReturn / bulkTransfer / bulkPlace: actor without member row is 422 not_allowed before any device tx" | R7 order |
| `bulk.server.test.ts` › "bulkTransfer: recipient = caller → 422 invalid_recipient; inactive/unknown → 422 member_not_assignable; no device tx" | AC 3 |
| `bulk.server.test.ts` › "bulkTransfer: member_not_assignable from a device tx stops the run" | Race |
| `bulk.server.test.ts` › "bulkPlace: unknown seat 422 not_found, disabled room 422 room_disabled, seat occupied by someone else 422 seat_not_yours; no device tx" | AC 3 |
| `bulk.server.test.ts` › "bulkPlace: placement_changed retried once, then skipped" | Race |
| `src/server/devices/bulk.db.test.ts` › "holder return: held devices get a pending return + device.return_start audit + work_device_return per Manager+; pending-handoff device skipped handoff_pending; another member's, org-inventory and unknown ids skipped not_found and untouched" | AC 1, 2, 6 (mixed selection) |
| `bulk.db.test.ts` › "holder transfer: held devices get a pending transfer to the recipient with the note + device.transfer_start audit + one device_transfer_waiting per device; others skipped not_found; no rows for skipped" | AC 1, 2, 6 |
| `bulk.db.test.ts` › "holder transfer: to self 422 invalid_recipient; to an inactive member 422 member_not_assignable; nothing written" | AC 3 |
| `bulk.db.test.ts` › "holder place: devices placed at the caller's seat as secondary (device.place / device.move audit); second primary skipped seat_has_primary; already-there device is done with no audit row; another member's device skipped not_found" | AC 1, 2, 6 |
| `bulk.db.test.ts` › "holder place: seat occupied by another member 422 seat_not_yours; disabled room 422 room_disabled; other-org seat 422 not_found; nothing written" | AC 3, R6 |
| `bulk.db.test.ts` › "holder unplace: placed devices return to my inventory (device.return audit), unplaced ones are done with no audit row" | AC 2 |
| `bulk.db.test.ts` › "holder actions by a Manager+ caller (member with Manager role) skip a device held by another member as not_found" | AC 1 (tier mapping guard, since the service takes no tier) |
| `src/app/api/devices/mine/bulk/mine-bulk-routes.test.ts` › "User, Manager and Admin: 200 no-store; service gets ctx.scope, ctx.sub and the deduped ids/values (no tier passed)" | Routes, AC 4 |
| `mine-bulk-routes.test.ts` › "bad bodies are 422 invalid_request / bulk_empty / bulk_too_many; service not called" | AC 5 |
| `mine-bulk-routes.test.ts` › "a service refusal is returned with its status and code; 503 without a pool" | AC 3, 4 |

## Approach
1. **Core extraction (no behaviour change).** In `handoffs.ts`, move the body of `startTransfer` (lines 155-209) into `export async function startTransferLocked(c: Query, scope, actorSub, tier, deviceId, v): Promise<{ handoffId: string; me: string | null }>`; `startTransfer` = `inTx(db, async c => { const r = await startTransferLocked(...); return loadOne(c, scope, tier, r.me, r.handoffId); })`. Same for `startReturnLocked` (lines 224-272). Keep the query order exactly (existing `handoffs.test.ts` may assert the sequence). In `devices.ts`, move lines 281-393 into `placeDeviceLocked(..., opts: { expectFirstRead?: boolean } = {})`; replace `v.expectedSeatId` at line 366 with `opts.expectFirstRead ? dev[0].seat_id : v.expectedSeatId`; the noop branch (line 371) becomes `return`; `placeDevice` = `inTx(core → reload)`. Run `pnpm test` + `pnpm test:db` here to prove the single paths are unchanged.
2. **Types.** `BulkAction` += `"return" | "transfer" | "place"` in `src/lib/devices/bulk.ts` line 6.
3. **Validators** in `device-bulk.ts`, following `validateBulkAssign` (lines 41-49):
   - `validateBulkReturn(body, today)`: split `{ids, ...rest}`; reject a `kind` key in `rest` (`bad("kind")`); `validateHandoffStart({ ...rest, kind: "return" }, today)`; on failure `bad(field)`. Value `{ ids, note }`.
   - `validateBulkTransfer(body, today)`: same with `kind: "transfer"`. Value `{ ids, toMemberId, note }`.
   - `validateBulkPlace(body)`: split; reject an `expectedSeatId` key; `validatePlacementPut({ ...rest, expectedSeatId: null })`; value `{ ids, placement: { seatId, role } }`.
4. **Services** in `src/server/devices/bulk.ts` (no `tier` parameter: the effective tier is always `"user"`, so `hiddenFromActor` turns every non-held device into `not_found` and `decidePlacement` requires the caller to occupy the target seat, for every caller tier):
   - Each first does `actorMemberId(pool, scope, actorSub)`; `null` → `{ ok:false, status:422, code:"not_allowed" }` before any write (as `bulkTakeBack`, line 106).
   - `bulkReturn(pool, scope, sub, ids, v)`: `deviceStep(pool, "return", (c,id) => startReturnLocked(c, scope, sub, "user", id, { kind:"return", note: v.note }).then(() => {}))`.
   - `bulkTransfer(pool, scope, sub, ids, v)`: up-front `orgQuery` `select status from members where org_id = $1 and id = $2` (as `bulkAssign`, line 71); `v.toMemberId === me` → 422 `invalid_recipient` (every device would be held by the caller, so this is the single action's refusal for all of them); not active/unknown → 422 `member_not_assignable`. Then `deviceStep(..., { stopOn: "member_not_assignable" })` with `startTransferLocked(..., "user", ...)`.
   - `bulkPlace(pool, scope, sub, ids, v)`: when `v.seatId !== null`, up-front `select s.occupant_id, r.disabled_at is not null as disabled from seats s join rooms r on r.org_id = s.org_id and r.id = s.room_id where s.org_id = $1 and s.id = $2`; no row → 422 `not_found`; disabled → 422 `room_disabled`; `occupant_id !== me` → 422 `seat_not_yours` (same order as `placeDevice`: room before seat rule). Then `deviceStep(pool, "place", (c,id) => placeDeviceLocked(c, scope, sub, "user", id, { ...v.placement, expectedSeatId: null }, { expectFirstRead: true }), { retry: "placement_changed" })`. A noop resolves without error, so it counts as done.
   - Notifications: none added in bulk.ts; each core writes the single action's notifications inside its device tx (A1).
5. **Routes** (copy `src/app/api/devices/bulk/assign/route.ts` minus `canBulk`): `withAuth(..., { tier: "user" })`, `getPool()` → 503, `readJson(req, BULK_BODY_MAX_BYTES)` → 422 `invalid_request`, validator → 422 `v.code`, service, `apiError(r.status, r.code)` or `Response.json(r.value, { headers: { "Cache-Control": "no-store" } })`. Return/transfer pass `todayUtc7(new Date())`. Routes import only `@/lib/**` and `@/server/**` (R1).
6. **Docs.** D145 row in `work/decisions.md`; spec POR-03 bullet, DEV-14 cross-reference, change-log row (text in Assumptions A6).
7. **Tests** as listed; `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm test:db`.

Rules: R1 (routes are the only entry to server; services import `server-only` already), R6 (all SQL via `orgQuery` with `org_id = $1`; skipped other-org ids are `not_found`), R7 (wrapper is the only 401/403 source; every refusal is 422/409 and decided before the first write; whole-request checks run before any device tx), R2 not triggered (no schema change), R4 (no UI), R5 (tests above).

## Specialist input used
`consult-api-platform-engineer.md`:
- Adopted F1/R3 (reuse `deviceStep`, `runBulk`, `ids()`; 422 validation codes as SIM-128).
- Adopted F2 (extract `startTransferLocked`, `startReturnLocked`, `placeDeviceLocked`) — without the `notify:false` option, because notifications stay per device (A1).
- Adopted F3 (effective tier `"user"` for every caller; `not_found` for non-held = unknown, SIM-051). Strengthened: the services take no tier argument at all.
- Adopted F4: no overdue skip (the single actions have none); the ticket's "overdue rules" reason is dropped.
- Adopted F5 (expected seat = first read, retry once on `placement_changed`).
- Adopted R1 route paths `/api/devices/mine/bulk/{return,transfer,placement}`.
- Adopted R4 up-front whole-request checks (recipient; seat existence, disabled room, occupant), `stopOn: "member_not_assignable"`, noop = done, `seat_has_primary` for the second primary.
- Rejected R5 "per batch" notifications: the notification kind is DB-constrained, so a batch kind needs a migration (High path); the consult's own fallback (per device) is used.
- Adopted R6 docs and R7 test list (Manager/Admin covered by a mocked-tier unit test plus a DB case with a Manager-role caller).

## Assumptions
- **A1 Notification granularity: per device**, exactly as the single actions (`transferWaiting` per handoff, `workDeviceReturn` per Manager+ per device), written in each device tx. Reason: smallest safe change, identical to the single action, no new kind/copy/migration. Bound: 1,000 per transfer batch to one recipient; 1,000 × number of Manager+ for returns. A batched kind (with an R2 migration) is a follow-up candidate if Ming finds it noisy.
- **A2 Route path**: `/api/devices/mine/bulk/*` next to the existing `mine` route (`src/app/api/me/devices/` does not exist; `/api/devices/bulk/*` is Admin-only DEV-14). The static `mine` segment wins over `[id]` in the App Router.
- **A3 Noop handling**: a device already at the target (same seat and role, or already in my inventory for unplace) is reported **done** with no audit row, as the single placement answers 200 with no write.
- **A4 Unknown-seat code**: whole-request **422 `not_found`** (existing `ApiErrorCode`; the ticket asks for "whole request 422 for a bad target"; no new code). A seat in another org is the same `not_found` (R6).
- **A5 Whole-request vs per-device**: transfer to self is a whole-request 422 `invalid_recipient` (a non-held device would be `not_found` anyway, so the result is the same as per-device). Up-front seat checks are re-checked per device inside the lock by the core; a race turns into a per-device skip.
- **A6 Doc text** (implementer may polish wording, not meaning):
  - D145 (2026-12-06): "Holder bulk device actions (SIM-134, Ming 2026-12-05): every member can bulk return (DEV-09), transfer to one active member (DEV-08) and place / move / unplace at one seat they occupy (DEV-03 to DEV-05) on devices they hold, via `POST /api/devices/mine/bulk/{return,transfer,placement}`. Every tier acts with the User rules, so only held devices are touched; any other id is skipped `not_found` (SIM-051). DEV-14 mechanics (1,000 ids, one transaction per device, skip with reason, done/skipped report). Notifications stay per device as the single actions; a device already in place counts as done. No bulk extension. | Owner, 2026-12-05: Trả về kho, Chuyển giao, Đặt / chuyển chỗ"
  - POR-03 new bullet: "Bulk on the member's own devices (D145): select several held devices, then Return to the org inventory, Transfer to one member (one optional note) or Place / move / back to my inventory at one seat the member occupies; each device follows its single action's rules; invalid ones are skipped with a reason (DEV-14 pattern)."
  - DEV-14 sentence: "Holders run their own bulk return / transfer / placement from My Portal (POR-03, D145)."
  - Change-log row: "| 2026-12-06 | D145: holder bulk device actions (return, transfer, place / move / unplace) on My devices; POR-03 amended, DEV-14 cross-reference. |"
- **A7 Validation status**: 422 (SIM-128) rather than the single actions' 400, so SIM-134.1 handles one shape for all bulk routes.
- **A8 Hotspots**: no other open ticket (IN_PROGRESS / REVIEW / DONE) edits these files (SIM-132 is UI only). SIM-134.1 builds on this API after merge.
- **A9 Size**: about 350 product lines (refactor ~80, services ~110, validators ~50, routes ~90, docs) plus tests; one implement/review cycle.

## Blocking questions
None.

## Split proposal
None.
