Status: READY

# Plan — SIM-087: Admin temporarily disables a room (hide from Users, release all seats)

## Scope summary
`docs/spec-v1.md` §6 **ROO-03** (lines 238-284) is the scope reference. The quotes below are the parts this plan relies on.
- "Only an Admin (including the D86 super-admin grant) disables or re-enables a room. A Manager cannot (422 `not_allowed`)."
- "Before disabling, the Admin sees the impact, as for delete (ROO-01): occupied seats, members affected, devices placed in the room, pending seat requests and members checked in there now."
- "On confirm, in one transaction (SYS-02), with the room row locked so no assign, approval, placement, check-in or chat post slips in": seats released with primaries demoted (invariant 8, DEV-06); devices back to the owner's inventory, "owners and pending handoffs are unchanged"; pending requests "rejected with the note "Room disabled", decided by the Admin"; active check-ins end "checked out by `system`"; "the room's chat messages and chat read states are deleted"; "the room is marked disabled (time, Admin `sub`)".
- "Disabling an already disabled room returns 200 and writes nothing".
- Audit: "one `room.disable` row whose meta lists the released (seat code, member) pairs and the counts of devices returned, requests rejected, check-ins ended and chat messages deleted, plus the rows the reused release, device, request and check-out paths already write."
- "**Users** never see the room ... Room, seat, layout, presence, chat and room-event APIs answer 404 for a User". "**Manager and Admin** still see it ... marked "Disabled" (text and icon, never colour alone), read-only for occupancy. It is not offered in the check-in view."
- "assign (SEA-03), request (REG-01), approve (REG-02), device placement (DEV-03 to DEV-05), check-in (PRE-03) and chat post (PRE-08) are refused with 422 `room_disabled`, checked inside the write transaction. A disabled room never has an occupant (server check; a DB constraint where feasible is a plan choice)."
- "The Admin can still edit the room's fields and code (ROO-01), its seats and "cannot seat" flags (SEA-01) and its layout (LAY-01 to LAY-05), and can delete it." (ROO-01 line 236 says the same.)
- "Dashboard: a disabled room is not counted at all, for every tier ... CSV export leaves its seats out too." (DSH-01 line 687 says the same.)
- "Re-enable ... Its seats come back **empty** ... Re-enabling an enabled room returns 200 and writes nothing. Audited as `room.enable`."
- §4 Room entity (line 135): "disabled at (optional), disabled by (optional) ... a disabled room has no occupied seat." DEV-06 (line 381) and PRE-05 (line 861) are amended the same way.
- `work/decisions.md` **D96** (2026-12-01) restates all of the above. Ming's source note includes "one ticket".

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only an Admin (incl. the D86 grant) disables or enables. A Manager gets 422 `not_allowed`; another org's room returns 404. | `src/app/api/rooms/route.test.ts` › "disable/enable/disable-impact: User 403, Manager 422 not_allowed, Admin passes, bad id 404". `disable.db.test.ts` › "super-admin actor disables (decided_by_id null)" and "other org's room -> 404". |
| 2 | The Admin sees the impact counts before confirming. | `disable.db.test.ts` › "getDisableImpact counts occupied seats, members, placed devices, pending requests, active check-ins". `src/ui/rooms/disable-flow.test.ts` › "impact lines". `RoomsView.test.tsx` › "Admin sees Disable / Enable". Manual: the dialog lists the counts before Confirm. |
| 3 | Disable is one transaction. Seats are released with primaries demoted; devices go back to their owners' inventory (owner kept); pending requests are rejected with "Room disabled"; check-ins end as `system`; chat and read states are deleted; one `room.disable` audit row lists the pairs and counts. | `disable.db.test.ts` › "disable on an occupied room: end state" (asserts every outcome plus the audit rows) and "a failure mid-way rolls back everything" (force the rooms backstop by pre-placing a device with the trigger disabled for that session, then assert nothing changed). `src/server/rooms/disable.test.ts` › "statement order and audit meta shape". |
| 4 | Disable and enable are idempotent: a repeat returns 200 and writes nothing. | `disable.db.test.ts` › "second disable / second enable: 200, no new audit rows, `updated_at` unchanged". `disable.test.ts` › "already disabled: only the lock statement runs, no notify". |
| 5 | While disabled, a User never sees the room. | `disable.db.test.ts` › "User read paths" is a parameterised test over every User read: `listRooms`, `listRoomSeats`, `getSeat`, `getRoomLayout`, `listRoomPresence`, `listMessages`, `markRead`, `deleteMessage`, `findVisibleRoom` (events) and search seat hits. It asserts 404 or absent for `user` and found for `manager`/`admin`. `src/lib/rooms/visibility.test.ts`. Route: `events` answers 404 for a User (route test). |
| 6 | Manager+ see the room marked "Disabled" and read-only. | `RoomsView.test.tsx` › "Disabled mark (text + icon) on the card". `seat-actions.test.ts` › "disabled room: no assign / request buttons; Admin edit buttons stay". `SeatsView` render test › "Disabled mark in the header". |
| 7 | Assign, request, approve, placement, check-in (self, move, provider) and chat post are refused with 422 `room_disabled` for every tier, inside the transaction. A concurrent assign racing a disable never leaves an occupant. | `disable.db.test.ts` › "write guards" (one case per writer, as a Manager, an Admin and a User where the writer allows it; provider returns `skip_room_disabled`) and "race: assign vs disable, both orders" plus "race: disable vs deactivateMember of the actor, no deadlock". Unit: `seats.test.ts`, `devices.test.ts` › "room_disabled after the room lock". |
| 8 | The Admin can still edit the room's fields, seats and layout, and delete the room. | `disable.db.test.ts` › "Admin edits a disabled room: updateRoom, addSeats, setCannotSeat, saveRoomLayout, deleteRoom succeed". |
| 9 | The Dashboard totals, room cards and CSV export leave a disabled room out. | `disable.db.test.ts` › "dashboard and export omit the room for every tier" (`getDashboard` totals and rooms, export `seats` rows). |
| 10 | Re-enable shows the room again with empty seats, restores nothing, and is audited as `room.enable`. | `disable.db.test.ts` › "enable: visible to User again, seats empty, requests still rejected, chat empty, one room.enable row". |
| 11 | R7 (auth codes only from the wrapper), R6 (org-scoped), D36 (copy in `src/ui/copy/`). | Route tests: the handler only answers 404 / 422 / 503. Every new query goes through `orgQuery` (review). `pnpm check:layers`. No literal UI strings in new `src/ui/**` files outside `src/ui/copy/`. |
| 12 | Migration and backstop. | `pnpm migrate:smoke`. `pnpm schema:check` new section 17: the pair check, the three trigger refusals, and the allowed cases (release in a disabled room, seat create in a disabled room). `disable.db.test.ts` › "backstop: raw occupant / device write into a disabled room -> 23514". `seats/pg-error.test.ts`, `devices/pg-error.test.ts` › "maps to room_disabled". |

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. `pnpm test:db` and `pnpm schema:check` run against the local compose DB (CI runs `test:db`).

## Ming verification after merge
- On the deployed instance: disable a real occupied room, then check it as a User (room gone, seat gone from My Portal, request shows "Rejected · Room disabled"), as a Manager (marked Disabled) and after re-enable (the ticket's manual test plan).
- After the deploy: confirm the migrate container applied `20261201150000_room_disable.sql` with no `lock_timeout` failure. If it did fail, re-run the deploy; the file is idempotent-safe because it runs in one transaction.

## Files to create / modify
Order follows the five commits in Approach.

| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261201150000_room_disable.sql` | **new**: columns, pair check, 3 immediate constraint triggers | ROO-03 entity, DB backstop | **Yes** |
| `db/migrations/README.md` | schema entry plus a rollback note | migration documentation rule | **Yes** (`db/migrations/**`) |
| `scripts/schema-check.mjs` | section `// 17 room disable (SIM-087)` | the scripted schema check covers each migration | no |
| `src/lib/rooms/types.ts` | `RoomDto.disabled: boolean`; new `DisableImpact` | DTO plus impact contract | no |
| `src/lib/rooms/visibility.ts` (+ `.test.ts`) | **new**, pure: `canSeeRoom(tier, disabled)` and `offeredRooms(rooms)` (drops disabled rooms for the check-in switcher and the placement picker) | one rule, unit-testable | no |
| `src/lib/api/error.ts` | add `room_disabled` to `API_ERROR_CODES` | new 422 code | no |
| `src/lib/requests/types.ts` | `ROOM_DISABLED_NOTE = "Room disabled"`; `RequestDto.reason: "room_disabled" \| null` | the rejected request shows why (D96) | no |
| `src/server/rooms/visibility.ts` (+ `.test.ts`) | **new**: `visibleRoomSql(alias, tier)`, `COUNTED_ROOM_SQL(alias)`, `findVisibleRoom(db, scope, tier, id)` | single read-rule helper (ticket risk note) | no |
| `src/server/rooms/rooms.ts` | `ROOM_SELECT` (61-64) adds `r.disabled_at is not null as disabled`; `listRooms(db, scope, view: Tier \| "counted")` (66-73) appends the filter; `toDto` (51-59) maps `disabled`; export `loadRoom` (75-83) and `inTx` (31-39) for `disable.ts` | read filter plus DTO | no |
| `src/server/rooms/disable.ts` (+ `disable.test.ts`) | **new**: `getDisableImpact`, `disableRoom`, `enableRoom` | the service | no |
| `src/server/rooms/disable.db.test.ts` | **new**: every DB case listed under Tests | `pnpm test:db` | no |
| `src/app/api/rooms/[id]/disable/route.ts` | **new** `POST` | API | no |
| `src/app/api/rooms/[id]/enable/route.ts` | **new** `POST` | API | no |
| `src/app/api/rooms/[id]/disable-impact/route.ts` | **new** `GET` | API | no |
| `src/app/api/rooms/route.ts` | `GET` passes `ctx.tier` to `listRooms` (16) | User filter | no |
| `src/app/api/rooms/route.test.ts` | new permission and validation cases | AC 1, 11 | no |
| `src/server/presence/end.ts` | `EndReason` (9-14) adds `"room_disabled"` | system check-out reason | no |
| `src/server/seats/seats.ts` | `Refusal.code` adds `room_disabled`; `lockRoom` (236-250) selects `disabled_at` and returns `disabled`; `lockSeatIn` (279-296) returns `roomDisabled`; `setOccupant` (468) refuses when `v.memberId !== null && seat.roomDisabled`; `inTx` (51-59) maps `roomDisabled(err)` to 422; `getSeat` (187-196) adds `visibleRoomSql("r", tier)` to its `where`; `listRoomSeats` (207-213) uses `findVisibleRoom` | guard, read filter, backstop mapping | no |
| `src/server/seats/pg-error.ts` (+ test) | add `roomDisabled(err)`: 23514 and constraint `seats_occupant_room_enabled` or `devices_seat_room_enabled` | backstop is never a 500 on the new image | no |
| `src/server/seats/seats.test.ts` | update mocks matching `"select id, code from rooms"` (78, 122, 144-149, 197, 243); add guard cases | lock SQL changed | no |
| `src/server/requests/requests.ts` | `createRequest` (123) and `approveRequest` (189) refuse `seat.roomDisabled` with 422; `REQUEST_SELECT` (56-60) adds `q.note`; `RequestRow.note`; `toRequestDto` sets `reason` | guards; DTO note | no |
| `src/server/devices/devices.ts` | `placeDevice` (304-309): the rooms lock selects `id, disabled_at`; refuse 422 when the room of `v.seatId` is disabled (target only, not the source seat) | guard | no |
| `src/server/devices/tx.ts` | refusal union adds `room_disabled`; `inTx` maps `roomDisabled(err)` (imported from `@/server/seats/pg-error`) | backstop mapping | no |
| `src/server/devices/devices.test.ts` | update mocks at 83, 123 for the new lock SQL; add guard case | lock SQL changed | no |
| `src/server/presence/presence.ts` | `checkIn` (181-187) and `moveSeat` (370) select `disabled_at` and refuse 422 `room_disabled`; `applyProviderCheckIn` (265-271) returns the new `ProviderOutcome` `"skip_room_disabled"` (221-229); refusal union adds the code | guards | no |
| `src/server/presence/read.ts` | `listRoomPresence(db, scope, tier, roomId, now)` uses `findVisibleRoom` (20-26) | User 404 | no |
| `src/app/api/rooms/[id]/presence/route.ts` | pass `ctx.tier` (17) | User 404 | no |
| `src/server/chat/chat.ts` | `postMessage` (120-126) selects `disabled_at` and refuses 422 `room_disabled` after the 404 check and before `not_checked_in_here`; `listMessages` (183-189), `markRead` (372-378) and `deleteMessage` (307-313) take `tier` and answer 404 for a User on a disabled room (`visibleRoomSql` in the existing room query); refusal union adds the code | guard plus User 404 | no |
| `src/app/api/rooms/[id]/chat/route.ts`, `.../chat/read/route.ts`, `.../chat/[messageId]/route.ts` | pass `ctx.tier` | User 404 | no |
| `src/server/layout/layout.ts` | `readLayoutRows` room query (62-73) adds `and ${visibleRoomSql("rooms", tier)}` (alias = table name). `save.ts:193` already passes `"admin"`, so Admin layout edits are unaffected | User 404 | no |
| `src/server/realtime/room.ts` | replace `roomInOrg` with a re-export or a thin wrapper of `findVisibleRoom` that takes `tier` | User 404 on events | no |
| `src/app/api/rooms/[id]/events/route.ts` | call it with `ctx.tier` (22) | User 404 on events | no |
| `src/server/search/search.ts` | `seats` (95-113) takes `viewer` and appends `and ${visibleRoomSql("r", viewer.tier)}` to `select`; update its caller in the same file | User search | no |
| `src/server/dashboard/dashboard.ts` | `TOTALS_SQL` (29-34): `rooms`, `seats` and `occupied` count only `disabled_at is null` rooms (seats via a join to rooms); `listRooms(c, scope, "counted")` (77) | DSH-01 | no |
| `src/server/export/export.ts` | seats export `where` (36) adds `and r.disabled_at is null` | DSH-01 / CSV | no |
| `src/ui/copy/api.ts` | `room_disabled: "This room is disabled."` (the `satisfies` map at 88) | D36 | no |
| `src/ui/copy/rooms.ts` | disable/enable labels, Disabled mark, dialog title/body/confirm, impact line functions, enable error | D36 | no |
| `src/ui/copy/requests.ts` | `reasons.room_disabled: "Room disabled"` | D36 | no |
| `src/ui/copy/audit.ts` | `room.disable`, `room.enable` labels (26-31) | audit page | no |
| `src/ui/rooms/rooms-api.ts` (+ test) | `disableImpact(id)`, `disable(id)`, `enable(id)` | client calls | no |
| `src/ui/rooms/disable-flow.ts` (+ test) | **new**, pure: `disableImpactLines(impact)` | dialog text | no |
| `src/ui/rooms/DisableRoomDialog.tsx` | **new**, mirrors `DeleteRoomDialog`: load impact, list it, Confirm, `not_found` closes | Admin action | no |
| `src/ui/rooms/RoomCard.tsx` | "Disabled" mark (icon `block` + text) when `room.disabled` | Manager+ mark | no |
| `src/ui/rooms/RoomsView.tsx` (+ test) | Admin actions: "Disable room" / "Enable room" by state; props `onDisable`, `onEnable` | Admin UI | no |
| `src/ui/rooms/RoomsPage.tsx` | dialog kind `disable`; enable call with busy and error state, reload on done | Admin UI | no |
| `src/ui/seats/seat-actions.ts` (+ test) | `seatButtons(tier, seat, roomDisabled = false)`: `assign: null`, `request: false` when disabled; Admin edit buttons unchanged | read-only occupancy | no |
| `src/ui/seats/SeatActions.tsx` | pass `roomDisabled` | read-only occupancy | no |
| `src/ui/seats/SeatsView.tsx` | Disabled mark in the room header when `room.disabled` | Manager+ mark | no |
| `src/ui/seats/SeatsPage.tsx` | pass `resolution.room.disabled` down | wiring | no |
| `src/ui/checkin/room-presence-state.ts` (+ test) | **new**, pure reducer: a `not_found` result (quiet or not) gives `{status:"error", data:null, gone:true}` | leave a room that became 404 | no |
| `src/ui/checkin/useRoomPresence.ts` | use the reducer; expose `gone` | same | no |
| `src/ui/checkin/CheckinPage.tsx` | `roomCodes` from `offeredRooms(rooms.rooms)` (88); an effect on `roomPresence.gone` calls `reloadRooms()` and `reloadSeats()`. The seats 404 makes `roomId` null, which disposes the event stream (`useRoomEvents` cleanup) and the poll | check-in view leaves; switcher hides disabled rooms | no |
| `src/ui/devices/usePlaceTargets.ts` | room choices from `offeredRooms` | pickers | no |
| `src/ui/portal/MyRequestRow.tsx` | show `requestsCopy.reasons.room_disabled` when `request.reason === "room_disabled"` | My seat shows the reason | no |

Expect existing unit tests whose mocks match `"select id, code from rooms"` (seats, devices, requests, presence, chat) to need the new SQL text. Updating them is part of this list. Do not touch `src/server/rooms/rooms.ts` `lockRoom` (113-126): `disable.ts` runs its own lock query, so `rooms.test.ts` mocks stay valid.

## Data model / migration
`db/migrations/20261201150000_room_disable.sql` is forward-only and expand-only. It has no `begin`/`commit`, and its first line is `set local lock_timeout = '5s';`.

```sql
alter table rooms add column disabled_at timestamptz null, add column disabled_by text null;
alter table rooms add constraint rooms_disabled_pair_check check ((disabled_at is null) = (disabled_by is null));

-- A disabled room never has an occupant or a placed device (ROO-03, D96). Immediate: raised at the offending statement.
create function seats_occupant_room_enabled_check() returns trigger language plpgsql as $$
begin
  if exists (select 1 from rooms r where r.org_id = new.org_id and r.id = new.room_id and r.disabled_at is not null) then
    raise exception 'a disabled room cannot have an occupant'
      using errcode = '23514', constraint = 'seats_occupant_room_enabled';
  end if;
  return null;
end $$;
create constraint trigger seats_occupant_room_enabled_trg
  after insert or update of occupant_id, room_id on seats
  for each row when (new.occupant_id is not null) execute function seats_occupant_room_enabled_check();

create function devices_seat_room_enabled_check() ... -- same shape: seat -> room join, constraint 'devices_seat_room_enabled'
create constraint trigger devices_seat_room_enabled_trg
  after insert or update of seat_id on devices
  for each row when (new.seat_id is not null) execute function devices_seat_room_enabled_check();

create function rooms_disabled_empty_check() ... -- refuses if any seat of the room is occupied or any device sits on one
                                                  -- of its seats; constraint 'rooms_disabled_empty'
create constraint trigger rooms_disabled_empty_trg
  after update of disabled_at on rooms
  for each row when (new.disabled_at is not null and old.disabled_at is null) execute function rooms_disabled_empty_check();
```
- `disabled_by` is `text`, as the ticket says. It holds the actor `sub`.
- No index: rooms is tiny, and the filters are per-org scans.
- No data change. The existing `presence_checked_out_by_check` already allows `system`. `room_disabled` is a TypeScript `EndReason` only, and the audit `meta.reason` is jsonb.
- No downgrade (forward-only, D3). Rollback means going back to the previous image. That image ignores the columns, so it shows disabled rooms to Users again. A write into a disabled room gets a 500 from the trigger (not mapped by the old code), never a silent occupant. **Before rolling back, re-enable every disabled room.** The README entry says this.
- Trigger cost: one indexed rooms lookup per occupant or placement write. The `when` clauses skip releases and unplacements.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/rooms/[id]/disable-impact` | — | 200 `DisableImpact { occupiedSeats, members, placedDevices, pendingRequests, activeCheckIns }`, `no-store` | 404 `not_found` (bad uuid, missing, other org); 422 `not_allowed` (Manager); 503 | wrapper `{tier:"manager"}`, then `atLeast(ctx.tier,"admin")` before any DB call |
| POST | `/api/rooms/[id]/disable` | no body | 200 `RoomDto` (`disabled: true`); same when already disabled | 404; 422 `not_allowed`; 503 | same |
| POST | `/api/rooms/[id]/enable` | no body | 200 `RoomDto` (`disabled: false`); same when already enabled | 404; 422 `not_allowed`; 503 | same |
| GET | `/api/rooms` | — | `RoomDto` gains `disabled`; disabled rooms omitted for a User | unchanged | user |
| GET | rooms/[id]/seats, rooms/[id]/layout, rooms/[id]/presence, rooms/[id]/chat, rooms/[id]/events, seats/[id] | — | unchanged for Manager+ | **404 `not_found` for a User on a disabled room** | user |
| POST/DELETE | rooms/[id]/chat/read, rooms/[id]/chat/[messageId] | unchanged | unchanged | 404 for a User on a disabled room | user |
| PUT/POST | seats/[id]/occupant (member set), requests, requests/[id]/approve, devices/[id]/placement (seat set), me/presence (check-in and move), rooms/[id]/chat | unchanged | unchanged | **422 `room_disabled`** (any tier, inside the write tx) | unchanged |
| GET | requests/mine, requests (Manager list) | — | `RequestDto.reason: "room_disabled" \| null` | unchanged | unchanged |
| GET | dashboard, export/seats | — | disabled rooms are not counted and have no cards or rows | unchanged | unchanged |

R7: every new 404 and 422 is a domain answer. The handler never returns 401 or 403. The 422 `not_allowed` comes before any DB access, and `room_disabled` aborts the transaction before commit.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/rooms/visibility.test.ts` › canSeeRoom per tier × disabled; offeredRooms drops disabled rooms and keeps order | AC 5, 6 |
| `src/server/rooms/visibility.test.ts` › `visibleRoomSql` gives `r.disabled_at is null` for user and `true` for manager/admin; the alias is used; `COUNTED_ROOM_SQL` | AC 5, 9 |
| `src/server/rooms/disable.test.ts` › lock order (member `for key share` → room `for update` → seats `for update` order by id → devices → presence → seats clear → requests → chat → rooms update → audit → notify); idempotent path runs only the lock query and no notify; audit meta shape `{code, pairs:[{seat, memberId}], devices, requests, checkIns, chatMessages}`; enable no-op | AC 3, 4 |
| `src/server/seats/pg-error.test.ts` › `roomDisabled` maps both constraint names; does not map `devices_primary_owner_is_occupant` or another 23514 | AC 12 |
| `src/server/devices/pg-error.test.ts` / `devices.test.ts` › placement into a disabled room → 422; the source room disabled does not block; inTx maps the backstop error | AC 7, 12 |
| `src/server/seats/seats.test.ts` › setOccupant member into a disabled room → 422 after the room lock; unassign in a disabled room is not refused; inTx maps the backstop → 422 | AC 7 |
| `src/app/api/rooms/route.test.ts` › disable/enable/disable-impact: no auth 401; User 403; Manager 422 `not_allowed` with no pool call; non-uuid 404 | AC 1, 11 |
| `src/server/rooms/disable.db.test.ts` › end state of a disable on an occupied room: seats empty; primary → secondary and `seat_id` null with the owner kept; a pending handoff untouched; requests `rejected` with note `Room disabled` and `decided_by_id` = actor; presence `checked_out_by='system'` with audit `reason: room_disabled`; chat_message and chat_read gone; `disabled_at`/`disabled_by` set; one `room.disable` row plus `seat.unassign`, `request.reject` and `presence.system_check_out` rows | AC 3 |
| … › rollback on failure leaves everything unchanged | AC 3 |
| … › impact counts (5 numbers) | AC 2 |
| … › idempotent disable and enable | AC 4 |
| … › User read paths 404/absent and Manager+ found (parameterised list, AC 5); `listRooms(user)` omits and `listRooms(manager)` shows `disabled: true` | AC 5, 6 |
| … › write guards: setOccupant, createRequest, approveRequest (pending request inserted by raw SQL after disable), placeDevice, checkIn, moveSeat, applyProviderCheckIn (`skip_room_disabled`), postMessage, each as Manager and Admin (User where the path allows) → `room_disabled` | AC 7 |
| … › race: (a) an assign holding member+room share commits first, then the disable releases it; (b) the disable holds the room lock first, then the assign waits and gets `room_disabled`. Both end with no occupant | AC 7 |
| … › race: disable vs `deactivateMember` of the acting Admin → both finish, no 40P01 | lock order |
| … › backstop: raw `update seats set occupant_id`, raw `update devices set seat_id` in a disabled room → 23514 with constraint name; raw `update rooms set disabled_at` on an occupied room → 23514 `rooms_disabled_empty` | AC 12 |
| … › Admin edits a disabled room (updateRoom with code rename, addSeats, setCannotSeat, saveRoomLayout, deleteRoom) | AC 8 |
| … › dashboard totals and rooms, export seats omit the room for user/manager/admin | AC 9 |
| … › enable: User sees it, seats empty, nothing restored, `room.enable` row | AC 10 |
| … › super-admin actor (no member row): disable works, `decided_by_id` null, audit actor = sub; other org → 404 | AC 1 |
| `scripts/schema-check.mjs` › 17: pair check refuses one-of-two; the 3 triggers refuse with the right names; release (occupant null) and seat insert in a disabled room are accepted | AC 12 |
| `src/ui/rooms/disable-flow.test.ts` › one line per non-zero count; all zero → the "nothing to release" line | AC 2 |
| `src/ui/rooms/RoomsView.test.tsx` › Admin: Disable on an enabled room, Enable on a disabled one; Manager: no actions but the Disabled mark (text present, icon present); User: never gets disabled rooms (server), so no mark | AC 6, 2 |
| `src/ui/rooms/rooms-api.test.ts` › paths and methods of the 3 new calls; error code passthrough | AC 2 |
| `src/ui/seats/seat-actions.test.ts` › disabled room: assign null and request false for every tier; tags, cannot-seat and delete unchanged | AC 6, 8 |
| `src/ui/checkin/room-presence-state.test.ts` › quiet `not_found` → gone, data cleared; other quiet errors keep data | ticket UI bullet |
| `src/ui/portal/my-requests.test.ts` (or a MyRequestRow render test) › `reason: room_disabled` shows "Room disabled" | D96 (My seat) |

Domain focus: nothing here depends on dates beyond the existing UTC+7 work date reused by `endPresenceForRoom`. Empty and null fields are covered by the all-zero impact and the super-admin null `decided_by_id`. No pagination changes.

## Approach
Five commits, in this order, on the working branch:

1. **Migration, lib types, visibility.** Add the migration, the README entry and schema-check section 17. Add `RoomDto.disabled`, `DisableImpact`, `room_disabled` in `API_ERROR_CODES` with its copy, `src/lib/rooms/visibility.ts` and `src/server/rooms/visibility.ts`. `findVisibleRoom` returns `{id, code, disabled} | null` (R2, R6).
2. **Service and routes.** Write `disable.ts`.
   - `getDisableImpact`: the room exists, then one query. `occupiedSeats`, `placedDevices` and `pendingRequests` follow `impactOf` (`rooms.ts:181-200`). `members` is `count(distinct occupant_id)`. `activeCheckIns` uses `activeWhere` from `presence/sql.ts`.
   - `disableRoom` runs inside `inTx`:
     1. `select id from members where org_id=$1 and sub=$2 for key share` (the actor; null for a super-admin). This avoids the F4 deadlock with `deactivateMember`.
     2. `select id, code, disabled_at from rooms ... for update`. If missing, 404. If already disabled, return `loadRoom` with no further statements.
     3. Seats of the room `order by id for update`, returning `id, code, occupant_id`.
     4. Recompute the impact under the lock.
     5. Update devices: `role='secondary', seat_id=null` for seats of the room, returning `id`. The owner stays, so `devices_unowned_*` are not affected.
     6. `endPresenceForRoom(c, scope, actorSub, id, "room_disabled")`.
     7. `update seats set occupant_id=null ... where room and occupant_id is not null`, then one `seat.unassign` audit row per released seat with meta `{code, memberId:null, previousOccupantId, reason:"room_disabled"}`.
     8. `update seat_requests set status='rejected', note=ROOM_DISABLED_NOTE, decided_by_id=$actor, decided_at=now(), updated_at=now() where status='pending' and seat in room returning id, seat_id`, then one `request.reject` row each with `{seat, auto:true, reason:"room_disabled"}`.
     9. Delete `chat_read`, then `chat_message`, for the room, counting the messages.
     10. `update rooms set disabled_at=now(), disabled_by=$sub, updated_at=now()`. The `rooms_disabled_empty` trigger checks that the room is empty.
     11. Write the `room.disable` audit row.
     12. `notifyRoom` `presence` and `chat`.
     13. Return `loadRoom`.
   - `enableRoom`: lock the room `for update`. If it is already enabled, return the DTO. Otherwise clear both columns, write `room.enable` `{code}`, notify `presence` and return the DTO.
   - The three routes copy the `delete-impact` route shape with `{tier:"manager"}` and the `not_allowed` gate (precedent: `invitations/route.ts:20`).
3. **Write guards and backstop mapping.** Change the lock queries listed above to also read `disabled_at` and throw each module's own 422 `room_disabled` right after the lock. Do not guard inside the shared `lockRoom` unconditionally: Admin seat and layout edits use it. Map the backstop constraint names in `seats/pg-error.ts` and wire them into the seats and devices `inTx`. Leave `handoffs.ts:421` and `members/manage.ts:379` unguarded: they only move things out of a room.
4. **Read filtering.** Thread `tier` through presence read, the chat list, read and delete, layout, events, search seats and `listRooms`. Make the Dashboard and export count only enabled rooms for every tier. Leave these unfiltered on purpose: `requests/*` (the User must see the rejected request), `presence.ts:331` (check-out), `devices.ts:156` (devices have left the room), the member and group counts (Manager+ only, and no occupants remain).
5. **RequestDto.reason and UI.** Add the copy, the rooms-api calls, `DisableRoomDialog`, the RoomCard and SeatsView marks, the `seatButtons` read-only rule, check-in leave-on-404 with `offeredRooms`, the placement picker filter and the MyRequestRow reason.

Rules: **R1**: UI uses only `@/lib/*` and `src/ui/**`; the server is reached only through the new route handlers. **R2**: one new forward-only, expand-only migration. **R3**: no config. **R6**: every query uses `orgQuery`; the tier comes from the verified context; the D86 grant arrives as `ctx.tier === "admin"`. **R7**: see API contract. **D36**: all strings in `src/ui/copy/`. **R5**: tests above.

## Specialist input used
- **Adopted from the architect:**
  - F1 / R-c: the `deleteRoom` template and lock order.
  - F3: `{tier:"manager"}` + 422 `not_allowed`.
  - F4: lock the actor member first. I chose `for key share`, the minimum that blocks `deactivateMember`'s `for update` and covers the `decided_by_id` FK.
  - R-a: one visibility module, split into pure and SQL parts.
  - R-b: explicit guards, not inside the shared `lockRoom`; `applyProviderCheckIn` skips.
  - R-d: the API table.
  - R-f: the client leaves on 404; no server force-close.
  - R-g: ordered commits.
- **Adopted from the database consultant:**
  - Return devices to inventory with the owner kept.
  - Immediate seat and device triggers matched by constraint name only, so `devices_primary_owner_is_occupant` is never confused with them.
  - `lock_timeout`; no index; no request trigger.
  - Dashboard and export filter for every tier; the race and backstop tests; the README rollback note.
- **Disagreements resolved:**
  1. **Backstop: immediate, not deferred** (the DB consultant over the architect's option A). Immediate triggers raise at the offending statement inside the same `inTx` catch, so the mapping to 422 is identical. No legitimate transaction passes through a "disabled and occupied" state: disable clears first and marks last, and enable only clears. So deferral buys nothing. It would also mean the error surfaces at COMMIT next to the deferred `devices_primary_owner_is_occupant`, and which 23514 wins would depend on trigger order. I also add the architect's rooms-side trigger (`rooms_disabled_empty`, immediate) so the invariant holds in both directions, as the spec's "a disabled room never has an occupant" asks.
  2. **`endPresenceForRoom` before clearing occupants** (the architect's order, also `deleteRoom`'s). `endWhere` matches by seat, not occupant (`end.ts:39-44`), so both orders end the same rows today. Ending first keeps the rows "active" by `activeWhere` while they are closed, and it matches the existing room-wide path. The audit count comes from the impact recomputed under the lock (rows that are really active), not from `endWhere`'s row count, which may include stale rows of members who already lost the seat.
  3. **Notify only on a state change** (the DB consultant). The `pg_notify` from a real disable or enable is delivered at commit, so every open client refetches; the architect's goal (clients get the 404) is met. An idempotent repeat changes nothing, writes nothing (AC 4), and an `apiFetch` re-send causes no extra fan-out. Disable sends both `presence` and `chat` (the chat was deleted); enable sends `presence`.
- **Rejected:**
  - The architect's per-request "note" shown as raw text. The DB keeps the spec literal; the DTO carries a code (see Assumption 3).
  - The DB consultant's `decided_by_id` fallback to the target member (`manage.ts:441`). That fallback is for `device_handoffs`. `seat_requests.decided_by_id` is nullable (`init.sql:151`), and `rejectRequest` already writes `actor?.id ?? null`.
  - Filtering Manager+ search: the ticket and spec filter search for Users only.

## Assumptions
For Ming to confirm at the plan-approval gate:
1. **(Architect Q1)** User-tier writes to a disabled room (request, check-in, chat post) answer **422 `room_disabled`**, as D96 says "for every tier", even though the matching GETs answer 404. This is a small existence leak for a User who already knows a seat id.
2. **(Architect Q2, DB Q2)** Disabled rooms are **hidden from the Dashboard for every tier** (no card, not counted). Manager+ **seat/room pickers** (device placement, check-in switcher) hide them too. Only the Rooms page and the room view show them with the mark.
3. **(Architect Q3)** `seat_requests.note` stores the spec literal `"Room disabled"`. The API exposes `reason: "room_disabled"`, and the UI renders the text from `src/ui/copy/requests.ts` (D36).
4. **(Architect Q4)** Backstop: yes, three immediate triggers (see the migration). During the rolling deploy an old pod that writes into a disabled room gets a 500 instead of leaving an occupant. Rolling back the image requires re-enabling disabled rooms first (README note).
5. **(DB Q1)** Notify only on a real change (see Specialist input).
6. **(DB Q3)** `EndReason` `room_disabled` appears only in audit meta. No UI switches on it today.
7. **(DB Q4)** A super-admin actor with no member row sets `decided_by_id = null` (the existing `rejectRequest` behaviour), and the request shows no decider name.
8. A Manager who already has the check-in view open on a room when it is disabled is not forced out. Their presence read still succeeds and shows the room empty, and any write gets 422 `room_disabled` with the copy message. The room drops out of their switcher on the next room-list load. A User is moved out at the next signal or poll (presence 404 → reload rooms and seats → the stream closes).
9. Audit detail: one `seat.unassign` row per released seat and one `request.reject` row per rejected request, plus the existing `presence.system_check_out` rows. Returned devices are counted in `room.disable` meta, with no per-device row, as in `deleteRoom`.
10. An old pod could still create a *pending request* in a disabled room during the rollout (no request trigger). Approving it is refused by the new guard and the seat trigger. Cleaning it up is out of scope.
11. Hotspots: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on the board (`work/backlog.md`), so no rebase is expected.

## Blocking questions
None.

## Split proposal
This ticket is well above one implement/review cycle. I estimate about 2,000 changed lines: about 900 in tests, 450 in server code, 350 in UI and copy, and 200 in the migration and schema check. The planner guideline would plan only a first slice. But Ming decided **one ticket** (D96 source note: "one ticket"), and a server-only slice must not ship without its read filtering, or disabled rooms would leak to Users (architect R-g). So this plan covers the whole ticket as **one PR with the five ordered commits** in Approach, each reviewable on its own.

Fallback if Ming prefers two PRs at the gate:
- **SIM-087.1 (server):** commits 1-4. It is safe to ship alone: Users never see a disabled room, and only the API can disable.
- **SIM-087.2 (UI):** commit 5, plus `RequestDto.reason` if it is not taken in .1.
