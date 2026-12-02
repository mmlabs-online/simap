## SIM-087 architecture consult (ROO-03, D96)

### Findings

**F1. Most of the needed seams already exist.**
- Every occupant, device or request writer already takes the room row lock first:
  - `src/server/seats/seats.ts:236-250` (`lockRoom`, used by `lockSeatIn` at 279-296);
  - `src/server/devices/devices.ts:304-309`;
  - `src/server/presence/presence.ts:184, 268, 370`;
  - `src/server/chat/chat.ts:120-126`;
  - `src/server/devices/handoffs.ts:421`.
- `deleteRoom` (`src/server/rooms/rooms.ts:228-272`) is the template for disable: `lockRoom` `for update`, then seats `for update` in id order, then the impact recomputed under the lock, then the device update and `endPresenceForRoom`.

**F2. The room-existence checks are copy-pasted across read paths, with no tier input.**
Each path below needs the visibility rule:
- `rooms/rooms.ts:61-73` (`listRooms`, also used by the Dashboard at `dashboard/dashboard.ts:77`) and `:75-83` `loadRoom`.
- `seats/seats.ts:200-213` (`listRoomSeats`) and `:149` (the `seatRows` join, used by `getSeat` at 180-198). Both already receive `tier`.
- `layout/layout.ts:55-71` (`readLayoutRows`) and `:234` (`getRoomLayout`).
- `presence/read.ts:20-26` (`listRoomPresence`, no tier today).
- `chat/chat.ts:183-189` (`listMessages`) and `:375` (`markRead`, a User should get 404).
- `realtime/room.ts:5-14` (`roomInOrg`, called from `src/app/api/rooms/[id]/events/route.ts:22`).
- `search/search.ts:95-113` (seat hits; Users only).
- `dashboard/dashboard.ts:29-34`, the `rooms` and `seats` totals. These must exclude disabled rooms for every tier.
- `export/export.ts:27-38` (seat export; exclude). The device export at `:69-78` needs no change, because placed devices leave the room.
- Leave these unfiltered on purpose:
  - `requests/requests.ts:63-67` and `requests/read.ts`: the User must still see the rejected request.
  - `presence/presence.ts:331` (check-out).
  - `devices/devices.ts:156`: devices are no longer placed in the room.
- R1 helps: pages never query the DB, so these API reads are the whole surface.

**F3. Conflict: Admin-only versus "Manager gets 422 `not_allowed`".**
- Existing Admin routes use `withAuth(..., { tier: "admin" })` (`src/app/api/rooms/[id]/route.ts:27, 41`). With that, the wrapper answers 403 `forbidden` for a Manager (`with-auth.ts:81`).
- To match the spec, the new routes must use `{ tier: "manager" }` and refuse `ctx.tier !== "admin"` with 422 `not_allowed` before any DB work. That is R7-legal, because it is a domain refusal with no side effect. The precedent is `src/app/api/invitations/route.ts:20`.
- A User still gets 403 from the wrapper.

**F4. Deadlock risk in the disable transaction.**
- Rejecting requests sets `decided_by_id = <actor member>`, and that foreign-key check takes KEY SHARE on the actor's member row after the room is locked.
- `deactivateMember` (`members/manage.ts:362-387`) takes the member row `for update` first, then rooms `for share`.
- If one Admin deactivates the disabling Admin while the disable runs, the two transactions can deadlock. `rejectRequest` and `approveRequest` avoid this by locking members first (`requests.ts:24-37, 184, 252`).

**F5. The request "note" is never shown.**
- `seat_requests.note` exists (`db/migrations/20261120150000_init.sql:150`) but no code reads or writes it.
- `REQUEST_SELECT` and `RequestDto` (`requests.ts:56-77`) do not include it.
- So "Room disabled shown in My seat" needs a DTO change and a UI change.

**F6. The occupant invariant also covers check-in and chat.**
- Check-in requires the member to hold the seat (`presence/sql.ts:10-11` `activeWhere`).
- Chat post requires an active check-in (`chat.ts:129`).
- So "no occupant in a disabled room" already blocks check-in and chat. The explicit `room_disabled` guards are there for clear error codes.
- There is precedent for a database backstop: the named 23514 constraint triggers in `init.sql:236-268`, mapped in `*/pg-error.ts`.

**F7. Realtime.**
- `endPresenceForRoom` notifies only when it ended rows (`presence/end.ts:56-58`).
- Streams carry only the signal kind (`realtime/stream.ts:61-64`) and do not re-check access. A User stream that is already open stays open until token expiry, at most 60 minutes.
- After disable nothing user-generated can happen in the room, so only Admin layout or seat edits would still signal. The leak is timing only, never data.

### Recommendations

**R-a. One visibility module.**
- Put the pure rule in `src/lib/rooms/visibility.ts` as `canSeeRoom(tier, disabled)`, so it can be unit-tested.
- Put the database side in `src/server/rooms/visibility.ts`:
  - `findVisibleRoom(db, scope, tier, id)` returns `{ id, code, disabled } | null`. It replaces `roomInOrg` and the ad-hoc checks in presence read, chat list and read, layout and seats.
  - `visibleRoomSql(alias, tier)` returns `"<alias>.disabled_at is null"` for a User and `"true"` otherwise. Use it in `seatRows`, `listRooms` and search seats.
  - `ROOM_COUNTED = "r.disabled_at is null"` for the Dashboard and export, which apply it to every tier.
- `listRooms(db, scope, tier)` adds `disabled: boolean` to `RoomDto`. The Dashboard calls it with the counted mode.
- Thread `ctx.tier` into `listRoomPresence`, `listMessages`, `markRead`, `getRoomLayout` and the events route.
- Ties to the AC "a User never sees it" and the risk note "keep the rule in one helper".

**R-b. Write guards, not inside the shared `lockRoom`.**
- Admin seat and layout edits use the same `lockRoom` and must keep working (AC "Admin can still edit").
- So `lockRoom` should only return `disabled_at`. An explicit `assertRoomEnabled(room)` then throws 422 `room_disabled` in:
  - `setOccupant` (only when the target member is set);
  - `createRequest` and `approveRequest`;
  - `placeDevice` (the target seat's room; the select at `devices.ts:307` must read `id, disabled_at`);
  - `checkIn` and `moveSeat`;
  - `postMessage`.
- `applyProviderCheckIn` (`presence.ts:268`) runs in the background: there it should skip silently, not refuse.
- Add `room_disabled` to the `ApiErrorCode` union.

**R-c. Disable transaction: lock order and steps.**
1. Actor member row `for share` (as in `lockMembers`; fixes F4). A super-admin has no member row, so `decided_by_id` is null.
2. Room `for update`. If `disabled_at` is already set, return the DTO right away (idempotent, no writes).
3. Seats of the room `for update`, in id order.
4. Recompute the impact under the lock, including distinct occupants and the (seat code, member) pairs.
5. `endPresenceForRoom(..., "room_disabled")` before clearing occupants, so the check-ins end with the right reason. Add `"room_disabled"` to `EndReason` (`end.ts:9-14`); it is a TypeScript change only, no migration.
6. Clear the occupants with one bulk update that also demotes primaries and sets `seat_id = null` on every device in the room (as `deleteRoom:247-253`). One `seat.unassign` audit row per seat with `reason: "room_disabled"`.
7. `update seat_requests ... status='rejected', note='Room disabled', decided_by_id=$actor ... returning id`, then one `request.reject` audit row each with `{ auto: true, reason: "room_disabled" }`.
8. Delete `chat_message` and `chat_read` for the room. The room `for update` lock already excludes every chat writer (they take the room `for share` first), so no advisory lock is needed.
9. Set `disabled_at` and `disabled_by`, write the `room.disable` audit row, then `notifyRoom` `presence` and `chat`, both unconditionally.

Enable: room `for update`. If already enabled, no-op 200. Otherwise clear both columns, write `room.enable`, and notify `presence`.

**R-d. API contract.**

| Endpoint | Wrapper tier | Answers |
|---|---|---|
| `GET /api/rooms/[id]/disable-impact` | manager | 422 `not_allowed` for a Manager; 404; 200 `{ occupiedSeats, members, placedDevices, pendingRequests, activeCheckIns }` (a new lib type beside `DeleteImpact`; reuse `impactOf` plus the members and check-in counts) |
| `POST /api/rooms/[id]/disable` and `/enable` | manager | no body; 200 `RoomDto` with `disabled`; 404 for an unknown or other-org room; 422 `not_allowed` |

- The existing write routes add 422 `room_disabled`:
  - `PUT seats/[id]/occupant`;
  - `POST requests`;
  - `POST requests/[id]/approve`;
  - `PUT devices/[id]/placement`;
  - `POST me/presence`;
  - `POST rooms/[id]/chat`.
- User-tier GETs answer 404 `not_found`.
- `RequestDto` gains `note`.

**R-e. Database backstop (High path).**
Two options:
- **(A, recommended)** A deferrable, initially deferred constraint trigger `rooms_disabled_no_occupant` (23514, named as in `init.sql:236-268`):
  - on `seats` when `occupant_id` is set to non-null, and on `devices` when `seat_id` is set to non-null: refuse if the seat's room has `disabled_at` set;
  - on `rooms` when `disabled_at` is set: refuse if any seat of the room is occupied.
  - Map the error to 422 `room_disabled` in `seats/`, `requests/` and `devices/pg-error.ts`. A deferred error surfaces at COMMIT, which `inTx` already catches around `withTx`.
  - It closes the rollout race in F6 / the ticket's rollout note. An old pod gets a 500 instead of a silent occupant, which is acceptable.
- **(B)** Server checks only. Simpler, but an old pod can leave an occupant behind during the rollout window.

Either way, the migration adds only nullable columns plus the pair check `(disabled_at is null) = (disabled_by is null)`, so the previous image keeps working.

**R-f. Realtime and UI.**
- Client side: when a refetch on the room page or check-in view returns 404, close the `EventSource` (`src/lib/realtime/client.ts`) and leave the room. Covered by unit tests.
- Do not add a server-side force-close for now (F7). If it is ever wanted, the clean way is a new signal kind `room` that every client treats as "refetch access".

**R-g. Split for reviewability.**
Ming said one ticket, so keep one ticket and one PR, but plan it as ordered, separately reviewable commits:
1. Migration, visibility module and lib types.
2. Disable/enable service, routes and DB tests.
3. Write guards and the backstop error mapping.
4. Read filtering for the six User read APIs, search, Dashboard and export.
5. `RequestDto.note` and the UI.

If the diff goes past about 1.5k lines, propose to Ming a split into SIM-087.1 (server: steps 1 to 4) and SIM-087.2 (UI: step 5). Server steps 1 to 3 must not ship without step 4, or a disabled room would stay visible to Users.

### Risks
- **Data leak:** one read path missed (F2 lists 10). Mitigation: R-a, plus one parameterised `*.db.test.ts` that hits every User GET path for a disabled room.
- **Deadlock (F4)** if the actor's member row is not locked first.
- **Uneven guards:** `placeDevice` locks several rooms without checking the result rows today, so the disabled check is easy to get wrong for the source room versus the target room. Only the target room should block.
- **Mixed 404/422 for a User:** a User who knows a seat id gets 422 `room_disabled` on POST but 404 on GET. That is a small existence leak (see open question 1).
- **Audit size:** the audit meta grows with the room's seat count (bounded by `LAYOUT_LIMITS.seats`). Acceptable.

### Open questions
1. Should User-tier writes (request, chat post, check-in) to a disabled room answer 404, matching the hidden-room rule, or 422 `room_disabled` as D96 says "for every tier"? I recommend following D96 as written unless Ming objects.
2. Should the Manager+ Dashboard still list disabled room cards with a "Disabled" mark? D96 says not counted at all, and I read it that way: hidden from the Dashboard for every tier.
3. Store the note "Room disabled" as a literal in `seat_requests.note` (the spec text) or as a reason code rendered from `src/ui/copy/` (D36)? I lean towards the code, if the spec allows it.
4. Backstop option A or B (R-e)? It is a High-path migration either way.

### Relevant files
- /home/user/simap/src/server/rooms/rooms.ts
- /home/user/simap/src/server/seats/seats.ts
- /home/user/simap/src/server/requests/requests.ts
- /home/user/simap/src/server/devices/devices.ts
- /home/user/simap/src/server/presence/end.ts
- /home/user/simap/src/server/presence/presence.ts
- /home/user/simap/src/server/presence/read.ts
- /home/user/simap/src/server/chat/chat.ts
- /home/user/simap/src/server/realtime/room.ts
- /home/user/simap/src/server/realtime/stream.ts
- /home/user/simap/src/server/layout/layout.ts
- /home/user/simap/src/server/search/search.ts
- /home/user/simap/src/server/dashboard/dashboard.ts
- /home/user/simap/src/server/export/export.ts
- /home/user/simap/src/server/members/manage.ts
- /home/user/simap/src/server/http/with-auth.ts
- /home/user/simap/src/app/api/rooms/[id]/route.ts
- /home/user/simap/src/app/api/rooms/[id]/events/route.ts
- /home/user/simap/db/migrations/20261120150000_init.sql
- /home/user/simap/db/migrations/20261201120000_room_chat.sql
