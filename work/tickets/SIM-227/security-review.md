# Security review — SIM-227

## Attempt 1

## SIM-227 security review (attempt 1), read-only

**Verdict: no blocker (🔴) and no should-fix (🟠) findings.** I read the code only, without a shell, so I ran no git diff and no checks. What I say below about the code is from reading it. Whether checks and tests pass is for the orchestrator to confirm (R5).

### Findings

**R6: every rewritten join is scoped to the org**
- 🟢 `/home/user/simap/src/server/presence/sql.ts:8-10`: `PRESENCE_FROM` joins rooms on `r.org_id = p.org_id and r.id = p.room_id` and left-joins seats on `s.org_id = p.org_id and s.id = p.seat_id`. The SIM-226 migration backs this up at the database level (`/home/user/simap/db/migrations/20261217120000_lobby_expand.sql:50,54`). The room key `(org_id, room_id)` and the seat key `(org_id, seat_id, room_id)` are both composite and include the org. So a row cannot point at another org's room or seat, and if it somehow did, the join would drop it.
- 🟢 Every query that uses `PRESENCE_FROM` goes through `orgQuery`, which throws unless the SQL contains `org_id = $1`. Each of these also has an explicit `p.org_id = $1`:
  - `read.ts:34`
  - `presence.ts:111, 472, 505`
  - `disable.ts:37`
  - `positions.ts:98, 148`
  - `lottery/near.ts:44`
  - `emotes.ts:68`
  - `lounge.ts:314`
- 🟢 Inside the `check_ins` subquery in `/home/user/simap/src/server/rooms/disable.ts:36-37`, the inner `s` alias shadows the outer `from seats s`. The subquery never uses the outer `s`, so it stays scoped by `p.org_id = $1 and p.room_id = $2`. This is correct.

**The new active rule**
- 🟢 `/home/user/simap/src/server/presence/sql.ts:16-18`: a row without a seat is active only when `p.seat_id is null and r.lobby`, and `r` is the same org's room from the inner join. In a room that is not a lobby, `s` is null, so `s.occupant_id = p.member_id` is null and the row is not active. A seated row still needs its seat held by the member. The whole condition is in parentheses, so no caller's surrounding `and` can change how it groups. `isActive` in `/home/user/simap/src/lib/presence/rules.ts:52-64` follows the same logic.
- 🟢 Within one org, every caller that acts in a specific room checks `room_id !== roomId` and answers 422 `not_checked_in_here`: `positions.ts:154`, `emotes.ts:74`, `lounge.ts:319`, `lottery/near.ts:50`. So an active row in one room cannot be used to act in another.

**Updates touch only the token's org**
- 🟢 `/home/user/simap/src/server/presence/presence.ts:469-473` (`setPresenceStatus`): the outer `t.org_id = $1` and the inner `p.org_id = $1` together limit the update to the caller's member and the active rule. Aliases `t` and `p` are separate, so the subquery cannot accidentally refer to the outer row.
- 🟢 `/home/user/simap/src/server/presence/end.ts:40-44` (`endWhere`): `p.org_id = $1` plus the condition. The room case (`p.room_id = $4`, line 96) is limited to the org. Room notifications use `p.room_id` values returned from those rows only.
- 🟢 `/home/user/simap/src/server/presence/presence.ts:348-365` (`checkOut`): the update is scoped to the org and the member. The lookup of room and seat codes after it filters `r.org_id = $1` and joins seats on `s.org_id = r.org_id`.

**R7: no late 401/403**
- 🟢 None of the changed server files returns a 401 or 403. Refusals stay 409 `not_checked_in` and 422 `not_checked_in_here` / `too_far` / `room_disabled`, and every auth check sits before any write.

**Notes (informational)**
- 💭 `sql.ts:18`: whether a room is a lobby is read at query time. If a lobby is later unmarked, its rows without a seat stop being active but are not closed. Nothing writes `rooms.lobby` yet. SIM-228 is meant to close these rows when a lobby is unmarked. The risk is stale rows, not exposed data.
- 💭 `end.ts:40-44`: `endWhere` now closes every open row from today that matches the condition, whether or not the row is still active (for example, a seat held by someone else now). This only touches the org's own stale rows and fits "ended by system". I can't compare it with the old text without git; it is not a security problem either way.
- 💭 `lottery/near.ts:55-58`: the fallback to the seat's spot only runs when `a.seat_id !== null`, so there is no `spots[null]` lookup. A lobby member with no stored position gets 422 `too_far`, which is the plan's default for Q3.

### Follow-ups (outside this ticket)
- SIM-228: close rows without a seat when a lobby is unmarked, and decide whether a disabled lobby should also block the active rule. Today the disable path closes them, so this is fine for now.
- SIM-230 (contract): `presence.room_id` becomes not null. Until then, a row with a null `room_id` silently drops out of every read because of the inner join. That is the data error the plan accepts, not a data leak.
