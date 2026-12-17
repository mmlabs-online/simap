Status: READY

# Plan — SIM-227: Presence reads the room from presence.room_id

## Scope summary
- `docs/spec-v1.md` PRE-16 *Data* (D216): "Presence gains `room` (§4): expand migration adds the column, backfills it
  from each row's seat's room and makes `seat` optional; **every read of the check-in's room uses `room`**. The previous
  image keeps working on the expanded schema (it never writes a seatless row). Contract steps (constraints, dropping
  reads through the seat) follow in a later migration (R2)."
- PRE-16 *Check in*: "no seat is needed or taken, the presence `seat` stays empty."
- PRE-16 *Setting*: "Unmarking a lobby ends its active check-ins, checked out by `system` (D82) ... Disabling (ROO-03)
  or deleting (ROO-01) a lobby ends them the same way." (This ticket makes the existing disable/delete/deactivate end
  paths find seatless rows; the unmark path is SIM-228.)
- `work/decisions.md` D216 (5): "Presence gains `room` by an expand migration (add, backfill from the seat's room,
  `seat` optional; room read from `room`); contract later (R2)."
- Ticket scope: `PRESENCE_FROM` joins rooms on `(org_id, room_id)` and left-joins seats; active rule
  `work_date = today and checked_out_at is null and ((seat_id is null and r.lobby) or s.occupant_id = member_id)`;
  `isActive` mirrors it; callers with their own `from seats s` move to `p.room_id`; DTO `seatId`/`seatCode` nullable.
- Schema it relies on (SIM-226, merged): `db/migrations/20261217120000_lobby_expand.sql` — `rooms.lobby`,
  `presence.room_id` (FK `presence_room_fkey` on delete cascade), composite FK `presence_seat_room_fkey
  (org_id, seat_id, room_id)`, check `seat_id is null or room_id is not null`, index `presence_org_room_date_idx`.
  The composite FK guarantees a seated row's `room_id` equals its seat's room, so every `s.room_id` → `p.room_id`
  swap below is behaviour-preserving for seated rows.

Refactor-only: no row without a seat is written by app code in this ticket (SIM-228). Lobby rendering is SIM-229.1.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | No presence query in `src/server/**` derives the room through `seats.room_id`. | Run (non-test files): `rg -n "s\.room_id\|join seats s\|from seats s" src/server/presence src/server/positions src/server/lottery/near.ts src/server/emotes src/server/music/lounge.ts -g '!*.test.ts'` → the only hit is `left join seats s` in `src/server/presence/sql.ts`. `rg -n "PRESENCE_FROM\|activeWhere" src/server -g '!*.test.ts'` → every hit file is in the Files table, and none of those queries selects or filters `s.room_id`. In `src/server/rooms/disable.ts` the remaining `s.room_id` / `from seats s` hits are the seat, device and request counts and the request reject (no presence). `rg -n "seat_id in \(select" src/server/presence` → no hit. The implementer pastes the three outputs into impl-log. |
| 2 | For seated rows every existing unit and DB test passes unchanged. | `pnpm test` and `pnpm test:db` green. Assertions of existing tests are not edited; the only allowed edits to existing test files are fixture additions of the new required fields listed under *Files* (`roomId` on presence stamps, `seatId`/`roomLobby` on the `isActive` fixture) — reviewer checks `git diff` of each existing test file is fixture-only. |
| 3 | DB tests with a seatless lobby row (inserted directly): it is active, is ended by member deactivation, room disable and room delete with `system`, can set a status, and is counted in the disable impact preview. | `src/server/presence/lobby-read.db.test.ts` cases L1–L10 (see *Tests to write*), run with `pnpm test:db src/server/presence/lobby-read.db.test.ts`. |
| 4 | A seatless row in a room that is not a lobby is never active. | `lobby-read.db.test.ts` › L3 (getMyPresence null, listRoomPresence empty, impact `activeCheckIns` 0, setPresenceStatus 409 `not_checked_in`, sendEmote 409 `not_checked_in`); `rules.test.ts` › "isActive: seatless row outside a lobby is never active". |
| 5 | Positions keyed by `(id, roomId, seatId, checkedInAt)`, so a position from an earlier room never comes back. | `src/lib/presence/stamp.test.ts` › "samePresence differs on roomId"; `positions.unit.test.ts` › "an entry stamped with another room is dropped by the list"; `near.test.ts` › "memberTile ignores a position stamped with another room". `rg -n "seatId: string; checkedInAt" src` → no hit outside `stamp.ts` (one stamp type). |

## Ming verification after merge
None (no visible change: no app path writes a seatless row until SIM-228).

## Files to create / modify
No file matches a High path (`.claude/loop.config.md` → High paths; no migration, no auth/config/http file).

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/presence/sql.ts` (lines 4–16) | `PRESENCE_FROM` = `presence p join rooms r on r.org_id = p.org_id and r.id = p.room_id left join seats s on s.org_id = p.org_id and s.id = p.seat_id`; `activeWhere` = `(p.work_date = $n::date and p.checked_out_at is null and ((p.seat_id is null and r.lobby) or s.occupant_id = p.member_id))` (whole expression parenthesised; requires the `p`, `r`, `s` aliases — doc comment says so); `ACTIVE_COLUMNS` uses `p.room_id`, `p.seat_id`, `s.code as seat_code` (null for a lobby row). | Core of the ticket (AC1, AC3, AC4). | No |
| `src/lib/presence/rules.ts` (lines 1, 51–60) | `ActiveRef.seatId: string \| null`; `isActive` takes `seatId: string \| null`, `roomLobby: boolean`, `seatOccupantId`, returns `workDate === today && !checkedOut && (seatId === null ? roomLobby : seatOccupantId === memberId)`; comment points to `sql.ts`. | Pure mirror of the SQL rule (rule 6). | No |
| `src/lib/presence/stamp.ts` (new) | `PresenceStamp = { id: string; roomId: string; seatId: string \| null; checkedInAt: string }` and `samePresence(a, b)` comparing all four. | One stamp type instead of three copies (architect R-d); AC5. | No |
| `src/lib/presence/types.ts` | `MyPresenceDto.seatId/seatCode` and `RoomPresenceMember.seatId/seatCode` become `string \| null`; export `SeatedMember = RoomPresenceMember & { seatId: string; seatCode: string }` and `isSeated(m): m is SeatedMember`. No per-member `roomId` (see Q1). | Ticket "Presence DTO types". | No |
| `src/server/presence/presence.ts` | `ActiveRow.seat_id/seat_code` nullable (59–68); `checkOut` (345–374): `returning id, seat_id, room_id`, then read codes with `from rooms r left join seats s on s.org_id = r.org_id and s.id = $3 where r.org_id = $1 and r.id = $2`, notify `rows[0].room_id` (seated: same audit meta and same room signal); `setPresenceStatus` (466–475): `update presence t set ... where t.org_id = $1 and t.id in (select p.id from ${PRESENCE_FROM} where p.org_id = $1 and p.member_id = $2 and ${activeWhere("$3")}) returning t.room_id` (UPDATE…FROM cannot left-join to the target, consult §5). `loadActive` and `getMyPresence` unchanged in text (they get the new `PRESENCE_FROM`). | Callers listed in the ticket; checkOut's seat→room lookup is a presence room read (AC1). | No |
| `src/server/presence/end.ts` (lines 32–47, 90–106) | `endWhere`: drop `from seats s`; `where p.org_id = $1 and ${cond} and p.work_date = $3::date and p.checked_out_at is null returning p.id, p.seat_id, p.member_id, p.room_id`; keep the statement starting with `update presence p set` (`rooms.test.ts:346`). Row type `seat_id: string \| null`. `endPresenceForRoom` cond = `p.room_id = $4`. Audit `meta.seat` = `r.seat_id` (null for a lobby row, see Q2). | AC3 (deactivate/disable/delete). | No |
| `src/server/presence/read.ts` (lines 30–35) | Select `p.seat_id, s.code as seat_code`; filter `p.room_id = $2`; order `p.checked_in_at, s.code` (nulls last). | AC1, AC3. | No |
| `src/server/rooms/disable.ts` (lines 36–37) | `check_ins` subquery = `(select count(*)::int from ${PRESENCE_FROM} where p.org_id = $1 and p.room_id = $2 and ${activeWhere("$3")})`; keep the alias `as check_ins` (`disable.test.ts:51`). Outer `from seats s` aggregate stays (always one row). | AC3 impact preview; today the query would fail with no `r` alias. | No |
| `src/server/positions/positions.ts` | Drop local `Active`/`sameActive` (29–32), use `PresenceStamp`/`samePresence`; `activeInRoom` (90–108): `p.room_id = $2`, stamp `roomId` = the `roomId` argument, `seat_id: string \| null`; `setOwnPosition` (139–155, 219): select `p.room_id`, stamp includes `roomId: a.room_id`; `walkTarget(..., { ownSeatId: a.seat_id })` (WalkWho already takes null). | Ticket (`Active` key gains `roomId`), AC5. | No |
| `src/server/realtime/positions.ts` (line 22) | `presence: PresenceStamp`. | AC5. | No |
| `src/lib/lottery/near.ts` (lines 23–45) | `memberTile` takes `PresenceStamp` for `entry.presence` and `active`, compares with `samePresence`. | AC5, one comparison. | No |
| `src/server/lottery/near.ts` (lines 33–61) | Select `p.room_id`; `seat_id: string \| null`; stamp with `roomId`; seat-spot fallback only when `a.seat_id !== null` (else tile null → 422 `too_far`, see Q3). | Ticket list; avoids `spots[null]`. | No |
| `src/server/emotes/emotes.ts` (line 66) | `select p.room_id`. | Ticket list. | No |
| `src/server/music/lounge.ts` (line 313) | `select p.room_id`. | Ticket list. | No |
| `src/lib/presence/status.ts`, `seat-presence.ts`, `whos-here.ts`, `src/lib/realtime/emotes.ts`, `src/lib/realtime/own-entry.ts`, `src/lib/chat/bubbles.ts`, `src/lib/lottery/winner-moment.ts`, `src/lib/sprites/remote.ts` | Type-only: parameters typed `RoomPresenceMember` / `Pick<RoomPresenceMember, …>` become `SeatedMember` / `Pick<SeatedMember, …>`. No logic change. | Type narrowing after the DTO change (architect R-c). | No |
| `src/lib/presence/open-tags.ts` (line 10) | `const active = my?.seatId ? seatViews[my.seatId]?.avatarSeed : null`. | `my.seatId` can be null. | No |
| `src/ui/checkin/CheckinPage.tsx` (lines 316–317, 591) | `members` = `useMemo(() => data && data.roomId === roomId ? data.members.filter(isSeated) : null, [roomPresence.data, roomId])` (one guard: seatless rows are not drawn until SIM-229.1); line 591: pass `my.seatId` if the prop type accepts null, else add `my.seatId !== null` to the `steer && my` condition — whichever `pnpm typecheck` needs, recorded in impl-log. | Type narrowing at the one room-presence entry. | No |
| `src/ui/checkin/useFindColleague.ts` (line 46) | `r.value.members.filter(isSeated)`. | Second entry of room presence into lib (`seatRows` needs a seat id). | No |
| `src/lib/presence/stamp.test.ts` (new) | Unit tests for `samePresence`. | AC5, rule 6. | No |
| `src/lib/presence/rules.test.ts` | Fixture `ok` gains `seatId: "s1", roomLobby: false` (assertions unchanged); new `isActive` cases. | AC4, rule 6. | No |
| `src/lib/lottery/near.test.ts` (line 50) | Fixture `active` gains `roomId: "r1"`; one new case. | AC5. | No |
| `src/server/realtime/positions.test.ts` (line 33), `src/server/lottery/buy.db.test.ts` (line 127) | Fixture stamps gain `roomId` (the room the entry is stored under). | New required stamp field; assertions unchanged. | No |
| `src/server/positions/positions.unit.test.ts` | One new case (stamp with another room dropped). The mock rows need no change: the stamp `roomId` comes from the `roomId` argument / `a.room_id`, already in the mock. | AC5. | No |
| `src/server/presence/lobby-read.db.test.ts` (new) | DB cases L1–L10. | AC3, AC4. | No |

If `pnpm typecheck` flags another `src/lib`/`src/ui` site, the implementer applies the same type-only narrowing (or a `seatId === null` skip that keeps seated behaviour) and lists it in impl-log with the reason (R4).

## Data model / migration
None. Uses the SIM-226 schema as is (`rooms.lobby`, `presence.room_id`, `presence_org_room_date_idx`).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
None (no new endpoint; `GET /api/me/presence` and the room presence read keep their shape, with `seatId`/`seatCode` typed nullable; values are never null until SIM-228 writes seatless rows).

## Tests to write
DB fixtures: `@/test/db/fixtures` (`newOrg`, `addRoom`, `addMember`, `addSeat`), lobby via `update rooms set lobby = true`, seatless row via
`insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source) values ($1, $2, null, $3, <today>, now(), 'self')`
(pattern of `presence-schema.db.test.ts:28–36`). Use a fixed `now` and its `workDateUtc7` as in `presence.db.test.ts`.

| Test (file › name) | Covers |
|---|---|
| `src/lib/presence/rules.test.ts` › "isActive: seated row held by the member is active; seat held by someone else or nobody is not" (existing cases, fixture extended) | AC2, AC4 |
| `rules.test.ts` › "isActive: seatless row in a lobby is active today and open; ended when checked out or an earlier work date" | AC3 |
| `rules.test.ts` › "isActive: seatless row outside a lobby is never active" | AC4 |
| `rules.test.ts` › "isActive: a seated row in a lobby room still needs its seat held" (seatId set, roomLobby true, occupant other → false) | AC4 edge |
| `src/lib/presence/stamp.test.ts` › "samePresence: equal stamps match; differs on id, roomId, seatId (incl. null vs id) or checkedInAt" | AC5 |
| `src/lib/lottery/near.test.ts` › "memberTile ignores a position stamped with another room" | AC5 |
| `src/server/positions/positions.unit.test.ts` › "an entry stamped with another room is dropped by the list" (store an entry under ROOM whose `presence.roomId` is another id, same id/seat/at → `listRoomPositions` returns none and clears it) | AC5 |
| `src/server/presence/lobby-read.db.test.ts` › L1 "lobby seatless row is active: getMyPresence returns roomId of the lobby, seatId and seatCode null; recent lists the lobby" | AC3, consult tests 1, 10 |
| L2 "listRoomPresence(lobby) lists the member with null seat fields; a seated room's list is unchanged" | AC3 |
| L3 "seatless row in a non-lobby room is never active: getMyPresence null, listRoomPresence empty, getDisableImpact activeCheckIns 0, setPresenceStatus 409 not_checked_in, sendEmote 409 not_checked_in" | AC4 |
| L4 "deactivateMember ends the lobby row with system: checked_out_by 'system', one presence.system_check_out audit with reason member_deactivated, meta.seat null" | AC3 |
| L5 "getDisableImpact counts the lobby check-in, then disableRoom ends it with system (reason room_disabled)" | AC3 |
| L6 "deleteRoom(force) on the lobby audits presence.system_check_out (reason room_deleted) and the row is gone by cascade" | AC3 |
| L7 "setPresenceStatus on a lobby row sets status_key and returns the DTO with seatId null; clearing with null works" | AC3 |
| L8 "sendEmote, setOwnPosition (free tile) and listRoomPositions accept the lobby member in the lobby; 422 not_checked_in_here from another room" | AC3 (each entry point, architect risk) |
| L9 "lounge check-in gate: addToLounge in a lobby that is a music lounge does not refuse a seatless lobby member with not_checked_in / not_checked_in_here; checkKioskReach with a stored position near the kiosk is ok, with no position is 422 too_far" | AC3 (lounge, lottery near; Q3 default) |
| L10 "R6: another org's lobby row is never read: listRoomPresence / getDisableImpact of org A ignore org B's row; an org-B token sees nothing of org A" | R6 |
| Existing suites (`presence.db.test.ts`, `disable.db.test.ts`, `rooms.db.test.ts`, `positions.db.test.ts`, `lounge*.db.test.ts`, `buy.db.test.ts`, `notify.db.test.ts`, unit tests) | AC2 |
| `presence.db.test.ts` is not edited; one new seated regression goes in `lobby-read.db.test.ts` › L11 "a seated row whose seat is now occupied by someone else is not active (unchanged rule)" | AC2 / consult test 9 |

L8/L9 may reuse the layout and kiosk setup of `positions.db.test.ts` and `buy.db.test.ts`; if a fixture is too heavy, the implementer may test the gate through the narrowest exported function and say so in impl-log.

## Approach
1. `sql.ts`: new `PRESENCE_FROM`, `activeWhere`, `ACTIVE_COLUMNS` (consult rec. 1–3). Keep `org_id` on every join (R6).
2. `rules.ts` `isActive` + `ActiveRef`; `stamp.ts` with `samePresence`. Unit tests first (rule 6).
3. Server callers in this order: `end.ts`, `presence.ts` (`checkOut`, `setPresenceStatus`, types), `read.ts`, `disable.ts`, `positions.ts` + `realtime/positions.ts`, `lottery/near.ts` (server + lib), `emotes.ts`, `lounge.ts`.
4. DTO types + client narrowing (`types.ts`, lib signatures, `CheckinPage.tsx`, `useFindColleague.ts`) until `pnpm typecheck` is green. No behaviour change: seatless rows are filtered out at the two client entry points.
5. Fixture-only updates to existing tests; new DB test file.
6. AC1 grep (three commands above) pasted into impl-log. Optional sanity: `explain` of the `read.ts` query in a local DB uses `presence_org_room_date_idx` (consult *Index use*); note the result in impl-log, no assertion.
7. Checks: `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm test:db`.

Rules: R1 — `stamp.ts` and `types.ts` are in `src/lib` (lib → lib, server → lib, ui → lib); no UI import of server. R6 — every join and the `in (select …)` repeat `org_id`; L10 tests it. R7 — no change to auth or status codes; refusals stay 409/422. R2 — no schema change. R4 — client changes are type narrowing only.

## Specialist input used
- database-optimizer rec. 1–4, 6–8: adopted as written (PRESENCE_FROM, parenthesised activeWhere, ACTIVE_COLUMNS, end.ts, disable impact subquery, positions key, grep check).
- database-optimizer rec. 5 (setPresenceStatus): adopted the `id in (select … from PRESENCE_FROM …)` variant, because an `UPDATE … FROM rooms r left join seats s` cannot reference the target `p` in its join condition.
- database-optimizer "outside your list": `disable.ts:115`, `rooms.ts:322`, `manage.ts:451` are **devices** updates (no presence) — left unchanged; `disable.ts:148` is the request reject — unchanged; room delete ends presence through `endPresenceForRoom`, which now uses `p.room_id`. `presence.ts:362` (checkOut lookup) — changed to read the room from the presence row (AC1); `:394`, `:429` seat lookups — unchanged.
- database-optimizer tests 1–11: all adopted (L1–L11, rules/stamp unit tests).
- database-optimizer *Index use*: EXPLAIN kept as an optional impl-log note, not an AC.
- software-architect R-a: adopted (PRESENCE_FROM is the only way to get the rule's aliases; the two UPDATEs use it through a subquery or need no join).
- software-architect R-b: adopted — only `seatId`/`seatCode` nullable, no per-member `roomId` (Q1).
- software-architect R-c: adopted with one change: narrowing happens once at the two client entry points (`CheckinPage`, `useFindColleague`) plus type-only `SeatedMember` signatures, instead of a guard inside every lib function — fewer edits, same behaviour.
- software-architect R-d: adopted (`src/lib/presence/stamp.ts`).
- software-architect R-e: adopted (AC1 grep).
- Open question "SeatedMember in types.ts or SIM-229.1": put in `types.ts` now; SIM-229.1 removes the filters.

## Assumptions
- AC2 "passes unchanged" means assertions unchanged; existing fixtures may gain the new required fields (`roomId` on presence stamps in `realtime/positions.test.ts:33`, `buy.db.test.ts:127`, `near.test.ts:50`; `seatId`/`roomLobby` in `rules.test.ts:60`). Reviewer checks these diffs are fixture-only.
- A row with `presence.room_id` null (possible only as a data error until SIM-230) drops out of every read through the inner `join rooms`; treated as a data error, not handled (architect risk).
- For a lobby row, `moveSeat` answers 409 `not_checked_in` (its old seat is not found) and `checkIn` to another room answers 409 `already_checked_in`; checking out works and now audits `room` with `seat: null` and signals the lobby. Lobby writes and move room are SIM-228.
- `r.lobby` is read at query time: if a lobby is unmarked, its seatless rows stop being active without being ended. SIM-228 ends them on unmark (OQ-287); nothing writes `rooms.lobby` before SIM-228.
- Room delete impact (`rooms.ts` `impactOf`) does not count check-ins, so a lobby with check-ins deletes without `force`; unchanged here (seated behaviour identical), SIM-228 owns lobby delete guards.
- Chat `has_seat` (`src/server/chat/sql.ts:12`) reads seats, not presence; a lobby member's avatar is dimmed in chat until SIM-229.1. Out of scope.
- Hotspots: no open ticket (`IN_PROGRESS`, `REVIEW`, `DONE` on `work/backlog.md`: GAME-044, SIM-225, SIM-231–233) is known to edit these files; SIM-228 and SIM-229.1 (BACKLOG) will edit `presence.ts`, `sql.ts`, `CheckinPage.tsx` and the lib sprite/realtime files after this merges.

## Blocking questions
Batch approval round: none stops the plan; each is planned with its default and Ming may override at approval.
1. **Per-member `roomId` on `RoomPresenceMember`?** The ticket says "`roomId` added"; `MyPresenceDto` already has it and `RoomPresenceResponse` carries it at the top level. Default: **no per-member field** (architect Finding 3); "roomId added" is met by `ActiveRef`/`PresenceStamp`/SQL rows.
2. **Audit `meta.seat` for a lobby row: null or omitted?** Default: **null** (key kept, `seat: null`) for `presence.system_check_out` and `presence.check_out`; audit rendering does not read it.
3. **`lottery/near.ts` and positions for a seatless lobby member in this refactor-only ticket.** Default: positions work as for any member (no own seat, so `ownSeatId: null`; free tiles and sit spots only). Kiosk reach uses the stored position only; with no position the tile is unknown → 422 `too_far`. SIM-228 adds the spawn tile as the fallback.

## Split proposal
None. Estimate: ~150 changed lines of server/lib/ui code plus ~350 lines of tests; one cycle.
