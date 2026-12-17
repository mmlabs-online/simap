Status: READY

# Plan — SIM-228: Lobby API: check in without a seat, move room, lobby flag

**This plan covers slice 1 of a proposed split** (see `## Split proposal`). Size M: the whole ticket is about 480 code
lines plus about 700 test lines, which is more than one implement/review cycle. Slice 1 is the lobby flag, the seat
guards, the system check-outs and the lobby check-in (with the spawn tile). Move room, the provider fallback and the
kiosk-reach fallback go to SIM-228.2. Ming confirms the split as Q1 in the batch round (default: split).

## Scope summary
From `docs/spec-v1.md` PRE-16 (D216), lines 2393-2414:
- *Setting*: "An Admin (including the D86 grant) marks a room as a lobby, or unmarks it, in the room edit dialog (ROO-01) … A Manager cannot (422 `not_allowed`). Every change is audited (SYS-03). An org may have many lobbies. A lobby may also be a music lounge (PRE-15)."
- "**No seats in a lobby** (phase 1; OQ-280): marking a room that has any seat is refused with 409 `room_has_seats`; placing a seat in a lobby (layout save LAY-01, SEA-01, ROO-04 import, LAY-08 output) is refused with 422 `lobby_no_seats`, checked in the write transaction."
- "Unmarking a lobby ends its active check-ins, checked out by `system` (D82), in the same transaction (OQ-287). Disabling (ROO-03) or deleting (ROO-01) a lobby ends them the same way."
- *Check in*: "Any member of every tier with a linked, active member record checks in to any open lobby … the presence `seat` stays empty. Members who have a seat may check in to a lobby instead of their seat room (OQ-284). The D86 super-admin (no member row) cannot (422 `not_allowed`, as PRE-15)."
- "Refusals (domain codes, never 401/403 after the auth wrapper, R7): a disabled lobby 422 `room_disabled` (ROO-03); checked in to another room 409 `already_checked_in` unless *Move room* applies; a lobby with no free tile to stand on 409 `lobby_no_space` (OQ-289). Checking in again to the same lobby returns 200 and writes nothing."
- "No headcount cap (OQ-282). Every read and write is scoped by the token's `org` (R6); another org's room is 404 (SYS-01)."
- "Points: the first check-in of the work date in a lobby runs the PTS-04 rules like any check-in."
- *On the map* (line 2428): "the character appears at the lobby's nearest `door` tile (PRE-07), else at any free walkable tile (LAY-01)".
- OQ-289 (line 4790): "check-in or move into a lobby with no door and no free walkable tile is 409 `lobby_no_space`".
- PRE-03 (line 1771): a same-day check-in after a check-out "reopens that day's row with the new room, seat (empty for a lobby, D216) … (D81)".
- PRE-05 (line 1797): "A lobby check-in (no seat) ends the same way on deactivation, or when its lobby is disabled, deleted or unmarked".
- ROO-01 (line 265): "Deleting a lobby first ends its active check-ins, checked out by `system` (D82), in the same transaction."

Orchestrator correction (adopted): `lobby_no_space` is **not** a headcount cap. OQ-282 says there is no cap. The code
means the lobby layout has no door entry tile and no free walkable tile (OQ-289).

Follow-ups this slice closes: SIM-226 security review 🟢 #2 ("lobby writers must always set `room_id` and validate it
as a lobby room in the token's org"). SIM-227 review and security review: "end lobby rows on unmark".

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A User with no seat checks in to an open lobby and appears as active there with seat null. A second identical call returns 200 and writes nothing. | `lobby-checkin.db.test.ts` C1 (DTO `seatId: null`, `roomId` = lobby; row `room_id` = lobby, `seat_id` null, source `self`; `getMyPresence` active; second call returns the same DTO; audit, presence and ledger counts unchanged) |
| 2 | Every refusal in slice 1 returns its code and status, and there is no 401/403 after the auth wrapper (R7). | C3 to C6 and C9, F2, F4, F5, F6. Grep: `rg -n "40[13]" src/server/presence/presence.ts src/server/rooms/rooms.ts src/server/seats/seats.ts src/server/layout/save.ts src/server/presence/spawn.ts` finds no new hit. Manager on `PATCH /api/rooms/[id]` stays 422 `not_allowed` at `src/app/api/rooms/[id]/route.ts:16` (unchanged; reviewer reads it). |
| 3 | (Move room: moved to SIM-228.2) | — |
| 4 | Marking a room with seats is refused. Adding a seat to a lobby is refused on every seat write path. | F2 (409 `room_has_seats`, flag and audit unchanged); F4 (SEA-01 `addSeats` 422 `lobby_no_seats`, no seat row, `seat_counter` unchanged); F5 (layout save 422 `lobby_no_seats`). ROO-04 import and LAY-08 `createRoomFromPlan` only create **new** rooms, which are `lobby = false` (column default), so no lobby can receive seats there; F8 asserts this. |
| 5 | Unmarking, disabling or deleting a lobby ends its active check-ins with `system` in the same transaction. | F3 (unmark: `checked_out_by = 'system'`, audit `presence.system_check_out` reason `lobby_unmarked`, plus `room.lobby` audit, both from one `updateRoom` call). F7 (unforced delete of a lobby with an active check-in: reason `room_deleted`). Disable is already covered by SIM-227 `lobby-read.db.test.ts` L5 (stays green). |
| 6 | (Provider fallback: moved to SIM-228.2) | — |
| 7 | All reads and writes are scoped by the token's `org` (R6). Another org's lobby is 404. | C9 (check-in to an org-B lobby with an org-A token: 404, nothing written); F6 (PATCH org-B room: 404). Every new query goes through `orgQuery` with `org_id = $1`. |
| 8 | (slice 1) Spawn tile is deterministic: a door entry, else a free walkable tile, else none. | `src/lib/presence/spawn.test.ts` (all cases), C5 (no space: 409) |

## Ming verification after merge
None. Everything is verifiable locally. A manual dev check (a lobby room plus a seatless member) belongs to SIM-229.1,
because no UI can check in to a lobby before it.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/presence/spawn.ts` (new) | `spawnTile(grid: Pick<WalkGrid,"w"\|"h"\|"entries"\|"free">, memberId: string): Tile \| null`. It picks from the door entry tiles that are `free`, else from all `free` tiles (row-major), using index `fnv1a(memberId) % n` (`fnv1a` from `src/lib/sprites/avatar.ts:26`). It returns null when neither set has a tile. Pure, so SIM-229.1 can use it in the client. | OQ-289, *On the map*; ticket "Server spawn tile" | no |
| `src/lib/presence/spawn.test.ts` (new) | Unit tests (below). | R5 | no |
| `src/lib/presence/rules.ts` | Add `decideLobbyCheckIn({active, roomId, todayRowExists, canStand})`, which returns `"same" \| "refuse_other_room" \| "refuse_no_space" \| "reopen" \| "insert"`. Existing `decideCheckIn` stays unchanged. | Pure rule first (planner rule 6) | no |
| `src/lib/presence/rules.test.ts` | Add `decideLobbyCheckIn` cases. | R5 | no |
| `src/lib/validate/room.ts` | `RoomPatchValue` gets `lobby?: boolean`; `PATCH_KEYS` gets `"lobby"`; a non-boolean value gives field `lobby` (same as `musicLounge`, :91-94). | PATCH `lobby` | no |
| `src/lib/validate/room.test.ts` | Cases for `lobby`. | R5 | no |
| `src/lib/rooms/types.ts` | `RoomDto.lobby: boolean` (doc comment: PRE-16). | Clients (SIM-229.2) read the flag | no |
| `src/lib/api/error.ts` | Add `room_has_seats`, `lobby_no_seats`, `lobby_no_space` to `API_ERROR_CODES`. | `apiError` is typed by these codes | no |
| `src/ui/copy/api.ts` | Messages for the 3 new codes (the `satisfies Record<ApiErrorCode, string>` at :200 forces it). | D36; typecheck | no |
| `src/ui/copy/audit.ts` | `"room.lobby": "Changed a room's lobby setting"` in `actions` (next to `room.music_lounge`, :30). | SYS-03 audit label | no |
| `src/server/rooms/rooms.ts` | `lockRoom` (:141-154) selects `lobby` (append to the column list: `select id, code, music_lounge, lobby from rooms …`, so the prefix-matching mocks in `rooms.test.ts` keep matching). `RoomRow`, `ROOM_SELECT` (:70) and `toDto` get `lobby`. `Refusal.code` gets `room_has_seats`. In `updateRoom` (:158-230): `lobbyChanged = patch.lobby !== undefined && patch.lobby !== current.lobby`. On mark: `select exists(select 1 from seats where org_id = $1 and room_id = $2)`, and seats give Abort 409 `room_has_seats`. On unmark: `endPresenceForRoom(c, scope, actorSub, id, "lobby_unmarked")` before the update. Then set `lobby = $n` in the same `update rooms`, and audit `room.lobby {from, to}` (separate from `room.update`, like `room.music_lounge`). Setting the current value is a no-op with no audit. | *Setting*, OQ-280, OQ-287 | no |
| `src/server/presence/end.ts` | `EndReason` gets `"lobby_unmarked"` (:9-15). | OQ-287 audit reason | no |
| `src/server/seats/seats.ts` | `lockRoom` (:243-257) also returns `lobby` (append `, lobby` after `as disabled` so the `seats.test.ts` prefixes still match). `Refusal.code` gets `lobby_no_seats`. In `addSeats` (:373), right after the room lock: `if (room.lobby) throw refuse(422, "lobby_no_seats")`. | SEA-01 guard | no |
| `src/server/layout/save.ts` | The room select (:67-72) adds `lobby`: `select layout_version, code, lobby from rooms …`. After the `layout_stale` check (:74), `if (rooms[0].lobby && value.seats.length > 0) throw refuse(422, "lobby_no_seats")`. `SaveRefusal` 422 gets `lobby_no_seats`. | LAY-01 / LAY-08 output guard (AI output reaches the DB only through this save) | no |
| `src/server/presence/spawn.ts` (new) | `import "server-only"`; `lobbySpawn(c: TxClient, scope, sub, roomId, memberId): Promise<Tile \| null>` = `readLayoutRows(c, scope, sub, roomId, "admin")` (`src/server/layout/layout.ts:65`; the caller has already locked the room and checked that it is open, so the tier only skips the visibility filter) → `walkGrid(v.layout, catalogSpecs(v.items, registrySpecs), v.seatShapes)` (as `positions.ts:73`) → `spawnTile`. A missing layout returns null. | Server-side `lobby_no_space` | no |
| `src/server/presence/presence.ts` | (a) `Refusal.code` gets `lobby_no_space` and `not_allowed`. (b) `writeCheckIn` (:141-173) takes `roomId: string` and `seatId: string \| null`. The insert gets an explicit `room_id`. The reopen sets `room_id = …, seat_id = …` together. (c) `checkIn` (:176-236) gets a 6th parameter, `access: "member" \| "super_admin" = "member"` (after `now`, so the ~90 existing calls stay valid), and its room select adds `lobby`. Lobby branch: see Approach. (d) `applyProviderCheckIn` (:301) passes `roomId: room[0].id` to `writeCheckIn` (signature only; the provider's behaviour is unchanged in this slice). | Lobby check-in; SIM-226 sec 🟢 #2 | no |
| `src/app/api/me/presence/route.ts` | PUT: `checkIn(pool, ctx.scope, ctx.sub, v.value.roomId, new Date(), ctx.access)`. | D86 `not_allowed` | no |
| `src/app/api/me/presence/route.test.ts` | Change :112 to `expect(a.slice(2, 4)).toEqual(["s1", ID])`, and add `expect(a[5]).toBe("member")`. | Existing assertion pins the argument list | no |
| `src/server/rooms/rooms.db.test.ts`, `src/server/rooms/rooms.test.ts`, and the UI/lib tests that build a full `RoomDto` (the 16 files with `musicLounge: false/true` fixtures, e.g. `src/ui/rooms/RoomsView.test.tsx`, `src/lib/room-switcher.test.ts`) | Fixture-only: add `lobby: false` wherever a `RoomDto` literal or an expected `toEqual` DTO now needs it. Record the list in impl-log. | `RoomDto.lobby` is required; typecheck | no |
| `src/server/rooms/lobby-flag.db.test.ts` (new) | F1 to F8. | R5 | no |
| `src/server/presence/lobby-checkin.db.test.ts` (new) | C1 to C11. Copy the fixture helpers from `src/server/presence/lobby-read.db.test.ts`. | R5 | no |

No High path is touched (`src/server/http/**`, `**/config.*` and migrations are unchanged).

## Data model / migration
None. `rooms.lobby boolean not null default false` and `presence.room_id` already exist
(`db/migrations/20261217120000_lobby_expand.sql:21,25`). The trigger fills `room_id` only on a seat change when
`room_id` is unchanged (:36). Writers therefore always pass both columns, and an explicit `room_id` with a null seat is
left as given and checked by `presence_room_fkey` (org-scoped).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PATCH | `/api/rooms/[id]` | adds optional `lobby: boolean` (additive) | `RoomDto` now has `lobby` | 200; 400 `invalid_request`; 404 `not_found`; 409 `room_has_seats` (new), `room_code_taken`; 422 `not_allowed` (Manager, unchanged :16) | Admin incl. D86 |
| GET | `/api/rooms`, `/api/rooms/[id]`-backed DTOs | — | `RoomDto.lobby` (additive) | unchanged | unchanged |
| PUT | `/api/me/presence` | unchanged `{roomId}` | `{presence}`; a lobby gives `seatId`/`seatCode` null (type already nullable, SIM-227) | 200; 404 `not_found`; 409 `already_checked_in` `{room}`, `lobby_no_space` (new); 422 `room_disabled`, `no_seat_in_room`, `not_allowed` (new: super-admin or no member row, lobby target), `no_linked_member` (seat room, unchanged), `member_not_assignable` | User+ |
| POST | `/api/rooms/[id]/seats` | unchanged | unchanged | + 422 `lobby_no_seats` | unchanged |
| PUT | `/api/rooms/[id]/layout` | unchanged | unchanged | + 422 `lobby_no_seats` | unchanged |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/presence/spawn.test.ts` › "picks a door entry tile when the room has a door" | nearest door entry |
| › "same member, same tile; the pick is fnv1a(memberId) % entries" | deterministic per member |
| › "an entry tile that is not free is skipped" | entries ∩ free |
| › "no door: a free walkable tile, never a blocked tile, sit spot or seat spot" | fallback |
| › "no door and no free tile: null" | `lobby_no_space` source |
| `src/lib/presence/rules.test.ts` › "decideLobbyCheckIn: active in the same lobby is same, even when it cannot stand" | idempotent first |
| › "decideLobbyCheckIn: active elsewhere is refuse_other_room" | 409 order |
| › "decideLobbyCheckIn: no active, cannot stand is refuse_no_space" | OQ-289 |
| › "decideLobbyCheckIn: reopen vs insert by todayRowExists" | D81 |
| `src/lib/validate/room.test.ts` › "lobby: boolean accepted alone; non-boolean is field lobby" | validator |
| `src/server/rooms/lobby-flag.db.test.ts` › F1 "Admin marks a seatless room: lobby true, one room.lobby audit {from:false,to:true}; marking again writes no audit" | flag, audit, no-op |
| › F2 "marking a room with a seat is 409 room_has_seats; flag and audit unchanged" | OQ-280 |
| › F3 "unmarking a lobby with two active check-ins ends both by system (reason lobby_unmarked), audits room.lobby, signals the room" | OQ-287 |
| › F4 "addSeats into a lobby is 422 lobby_no_seats; no seat row, seat_counter unchanged" | SEA-01 guard |
| › F5 "layout save of a lobby with fixtures only succeeds; with a seat in the body it is 422 lobby_no_seats" | LAY-01/LAY-08 guard |
| › F6 "PATCH lobby on another org's room is 404; nothing written" | R6 |
| › F7 "unforced delete of a lobby with an active check-in ends it with reason room_deleted" | ROO-01 |
| › F8 "a room created by import or from a plan is not a lobby" | ROO-04/LAY-08 cannot target a lobby |
| `src/server/presence/lobby-checkin.db.test.ts` › C1 "seatless User checks in to an open lobby: seat null, room set, audit seat null, checkin ledger row; second call writes nothing" | AC1, PTS-04 |
| › C2 "a member with a seat elsewhere may check in to a lobby (OQ-284)" | OQ-284 |
| › C3 "seat check-in active, lobby check-in is 409 already_checked_in {room}; and the other way round" | one active |
| › C4 "disabled lobby is 422 room_disabled" | ROO-03 |
| › C5 "lobby with no door and no free tile is 409 lobby_no_space, nothing written; with a door it succeeds" | OQ-289 |
| › C6 "super_admin access and a sub with no member row are 422 not_allowed on a lobby; no member row on a seat room stays 422 no_linked_member" | D86, unchanged seat path |
| › C7 "check out then check in to the lobby again: same row reopened, room_id lobby, seat_id null, no second ledger row" | D81 |
| › C8 "a seat-room row reopened into a lobby gets seat_id null; a lobby row reopened into a seat room gets both seat and room" | writeCheckIn refactor, trigger interplay |
| › C9 "another org's lobby is 404; nothing written" | R6 |
| › C10 "after an unmark, a check-in to the former lobby is 422 no_seat_in_room" | unmark/check-in serialise |
| › C11 "no cap: 5 members check in to a 1x1 lobby with one free tile" | OQ-282 (not a headcount) |
| Existing: `presence.db.test.ts`, `lobby-read.db.test.ts`, `auto.db.test.ts`, `rooms.db.test.ts`, `seats.test.ts`, `rooms.test.ts`, `save.test.ts` | regression on the seat path |

## Approach
1. **Pure code first.** Write `src/lib/presence/spawn.ts` and `decideLobbyCheckIn` in `rules.ts`, with their unit tests.
   `spawnTile` only reads `grid.entries` and `grid.free` (built by `walkGrid`, `src/lib/sprites/walk-path.ts:48-112`):
   entries are the in-room tiles next to a door, so each one is a "nearest door" tile. The hash spreads members over
   them deterministically.
2. **Validator, DTO, error codes, copy.** `room.ts`, `types.ts`, `error.ts`, `ui/copy/api.ts`, `ui/copy/audit.ts`.
3. **Flag (`rooms.ts` `updateRoom`).** Lock order: room `for update` (existing `lockRoom`), then the seat-exists read,
   then `endPresenceForRoom` (presence rows), then `update rooms`, then audit. This takes the same room `for update`
   lock as `addSeats` and layout save, so a concurrent seat create and a mark serialise. The lobby check-in takes the
   room `for share`, so an unmark and a check-in serialise too (C10). The `musicLounge` post-commit memory sync is
   unchanged.
4. **Seat guards.** `addSeats` and `saveRoomLayout` read `lobby` from the row they already lock `for update` and
   refuse before any write. Import and from-plan get no code change (F8 documents why).
5. **`writeCheckIn` refactor.** Pass `roomId` and a nullable `seatId`. The insert adds `room_id` (`$x::uuid`). The
   reopen sets `room_id`, `seat_id`, `source`, `checked_in_at`, `checked_out_*` and `status_key` together. The seat
   path passes `room[0].id`/`roomId`, so the seat path writes the same values as before (the trigger would have
   filled the same room).
6. **`checkIn` lobby branch** (`presence.ts:176`). Order:
   1. Member: when `access === "super_admin"`, `memberId = null`. Otherwise run the member select `for no key update`.
      Without a row, `memberId = null`. With a row whose status is not `active`, 422 `member_not_assignable` (as
      today).
   2. Room `select id, code, disabled_at is not null as disabled, lobby … for share`. No room gives 404.
   3. When `memberId === null`: a lobby gives 422 `not_allowed`; a seat room gives 422 `no_linked_member` (the seat
      path is unchanged).
   4. A disabled room gives 422 `room_disabled`.
   5. Not a lobby: the existing seat path, unchanged.
   6. Lobby: `active = loadActive`, `todayRow`. `canStand = active ? true : (await lobbySpawn(c, scope, sub, roomId,
      memberId)) !== null`, so an idempotent re-send never reads the layout. Then `decideLobbyCheckIn`:
      - `same` returns the DTO with no write;
      - `refuse_other_room` gives 409 `already_checked_in` with `room`;
      - `refuse_no_space` gives 409 `lobby_no_space`;
      - otherwise `writeCheckIn(seatId: null, roomId)`, audit `presence.check_in` `{room, seat: null, reopened}`,
        `notifyRoom(roomId, "presence")`, and on `insert` the same two `grantAuto` calls as the seat path.
   - Every refusal is thrown inside the transaction before any write (R7: no 401/403 anywhere in the server
     functions).
   - Lock order: member → room → presence (rooms.ts:267-281 note). The layout reads take no locks.
7. **Route.** Pass `ctx.access` to `checkIn`, and update the one route-test assertion.
8. **Fixture updates** for `RoomDto.lobby` (list them in impl-log, R4).
9. **Checks.** `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db`.

Rules:
- R1: lib stays pure; `spawn.ts` in server imports lib/server only.
- R6: every new SQL statement has `org_id = $1` via `orgQuery`; `presence_room_fkey` is org-composite.
- R7: domain codes only.
- R2: no schema change.
- R3: no config.
- R5: tests above.

## Specialist input used
- api-platform-engineer:
  - **Adopted:**
    - #2: no new check-in route; lobby branch in `checkIn`.
    - #3: `lobby` on PATCH, copying the `musicLounge` pattern with a separate `room.lobby` audit; lock first, then
      check seats; a same-value change is a no-op.
    - #6: domain codes and new `Refusal` codes.
    - #7: idempotent re-send with no write.
    - #8 (check-in part): `presence.check_in` with `seat: null`; `room.lobby` audit label.
    - Risk: "reopen must reset room_id and seat_id together".
  - **Adapted:**
    - #5: guard `addSeats` and layout save. Import and from-plan create only new rooms (default `lobby = false`), and
      no `createRoom` path seeds seats, so a guard there would be dead code; F8 asserts it instead.
    - #6 `not_allowed`: taken from `access`/no member row, scoped to lobby targets so the seat path keeps
      `no_linked_member`.
  - **Rejected:**
    - #10 (`activeCheckIns` in `DeleteImpact`): the spec does not ask for it (ROO-01 :265-267). Logged as a possible
      SIM-229.2 follow-up.
  - **Deferred to SIM-228.2:**
    - #1 (new `PUT /api/me/presence/room`);
    - #4 (moveRoom lock order);
    - #9 (move signals);
    - #11 (provider);
    - Open questions 1 (adopted here: distinct reason `lobby_unmarked`, existing `room_disabled`).
- database-optimizer:
  - **Adopted:**
    - #1: the `writeCheckIn` refactor.
    - #3: super-admin refusal before any write.
    - #5: read `lobby` from the already-locked row.
    - #6: `lobby_unmarked` `EndReason`; end before the flag write.
    - #8: spawn as a pure lib function, unit-tested.
    - #9: refusal codes and audit labels.
  - **Rejected:**
    - #2 capacity count and advisory lock: wrong reading. Per OQ-282 there is no cap, and `lobby_no_space` is "no
      door and no free walkable tile" (OQ-289), a property of the layout, not of the headcount. No count or extra lock
      is needed, because the room `for share` lock already serialises check-in against unmark and layout save.
  - **Open questions answered:**
    - "Lowest seat code vs seq": follow the existing behaviour. `lowestSeat` orders by `seq` (`presence.ts:118-128`).
      Seat codes are `formatSeatCode(roomCode, seq)` (`src/lib/rooms/seat-code.ts:5-9`, zero-padded), so seq order is
      the numeric code order D77 means ("lowest seat code"). It only differs from a plain text sort above 99 seats,
      where seq is the intended order. This matters only for Move room (SIM-228.2), which reuses `lowestSeat`.
    - "Upstream guard for ROO-04/LAY-08": none is needed (F8).
  - **Deferred to SIM-228.2:** #4 (moveRoom), #7 (provider).

## Assumptions
- **Spawn "nearest door"**: every `walkGrid` entry tile is next to a door, so all of them are equally nearest. The
  member-hash pick among them is the deterministic choice. Occupancy by other characters is not considered (no cap,
  OQ-282); characters may share a spawn tile.
- **`readLayoutRows` cost**: it runs only on a first lobby check-in or a reopen, not on an idempotent re-send. It
  reads seats (none in a lobby), fixtures and catalog items, which is acceptable.
- **Super-admin with a member row** (should not happen under D86, `org_roles: []`): the super-admin is treated as
  having no member, as `setOwnPosition` (`positions.ts:128`) and the lounge (`lounge.ts:286-288`) do.
- **`endWhere` closes open-but-inactive rows of today in the room** (SIM-227 note). For unmark this is the intended
  `system` end.
- **AI layout generate** (LAY-08) may still propose seats for a lobby on the client. The save guard refuses them
  (422). Hiding seat sets in the editor is SIM-229.2.
- **Hotspots**: none. GAME-045 and SIM-225 (DONE) touch none of these files. SIM-228.2 will rebase on
  `presence.ts`/`rules.ts` after this slice.

## Blocking questions
Batch-round questions; the plan proceeds with the defaults (status stays READY).
1. **Split SIM-228 into two tickets?**
   - Default: yes. This plan = SIM-228 (flag, seat guards, system ends, lobby check-in, spawn). New SIM-228.2 = Move
     room, provider fallback, kiosk-reach spawn fallback.
   - SIM-229.1 then depends on SIM-228.2.
2. **Provider "seatless member" (OQ-281, for SIM-228.2):** does the lobby fallback apply when the member has no seat
   in the **named** room, or only when they have no seat **at all** in the org?
   - Default: no seat at all (PRE-04 line 1785: "A member with no seat is checked in to the org's default lobby").
   - A member with seats elsewhere whose named room has none stays `skip_no_seat`, as today.
   - If the provider names a lobby, the check-in goes there.

## Split proposal
- **SIM-228 (this plan), about 270 code lines:** lobby flag on room PATCH, `room_has_seats`, `lobby_no_seats` on
  SEA-01 and layout save, unmark ends check-ins (delete and disable already do), lobby check-in with `lobby_no_space`
  and the D86 `not_allowed`, `writeCheckIn` room/seat refactor, spawn tile (lib and server).
- **SIM-228.2 (new ticket, depends on SIM-228), about 210 code lines:**
  - Move room (OQ-286):
    - Additive `PUT /api/me/presence/room` `{roomId}` with `validateMoveRoom`, `decideMoveRoom` in `rules.ts` and
      `moveRoom()` in `presence.ts`.
    - Lock order: member `for no key update`, then both rooms `for share` in one statement ordered by id, then
      `loadActive`, then the seat `for share`.
    - Refusal order:
      - 404;
      - 409 `not_checked_in`;
      - same room is 200 with no write;
      - target disabled is 422 `room_disabled`;
      - seat room to seat room is 409 `already_checked_in`;
      - no seat in the target seat room (`lowestSeat` by seq) is 422 `no_seat_in_room`;
      - a lobby target with no spawn tile is 409 `lobby_no_space`;
      - 422 `not_allowed` for the super-admin.
    - The update sets only `room_id`, `seat_id` and `updated_at`, so `checked_in_at` and `source` are kept. No
      `grantAuto`.
    - Audit `presence.move_room {from, to, fromSeat, toSeat}`; `notifyRoom` for both rooms; clear the old room's
      position entry and signal `positions`.
    - DB test: ledger count unchanged, plus a concurrent-move deadlock test.
  - Provider fallback in `applyProviderCheckIn`:
    - first open lobby `order by code limit 1 for share`, inserting with `seat_id` null and an explicit `room_id`;
    - the same `grantAuto` `when` guards;
    - with no lobby, `skip_no_seat`.
  - Kiosk-reach fallback (SIM-227 review follow-up): `src/server/lottery/near.ts` uses `lobbySpawn` for a seatless
    member with no stored position.
