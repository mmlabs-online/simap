# Consult — software-architect (2026-12-17)

## SIM-227 architect consult: presence contracts and boundaries

### Findings
1. **The active rule is in two places and both have to change together.** `activeWhere` in `src/server/presence/sql.ts:10` uses the aliases `p`, `s` and (after this change) `r`. The pure function `isActive` in `src/lib/presence/rules.ts:52` has no notion of a lobby or a missing seat. `rooms/disable.ts:36` calls `activeWhere` from its own `from presence p join seats s` with no `r` alias. Once the rule reads `r.lobby`, that query fails with a SQL error rather than quietly missing rows. Same problem in `setPresenceStatus` (`presence.ts:469`, `update … from seats s`) and in `end.ts:42`.
2. **`PRESENCE_FROM` callers that filter or select `s.room_id`:** `read.ts:34`, `positions.ts:102` and `:147`, `lottery/near.ts:42`, `emotes.ts:66`, `lounge.ts:313`, and `ACTIVE_COLUMNS`. Once seats is a left join, every one of these returns null for a lobby row, or drops it in a `where`. Each must change to `p.room_id`.
3. **The DTO change is smaller than the ticket says.** `MyPresenceDto` already has `roomId`, and `RoomPresenceResponse` has it at the top level. Only `seatId` and `seatCode` need to become nullable. Adding `roomId` to each `RoomPresenceMember` duplicates what the response already carries.
4. **Nullable seat ids break the type check in these `src/lib` modules:**
   - `presence/status.ts:19`: `out[m.seatId]` indexes by a value that can now be null.
   - `presence/seat-presence.ts:15`, `whos-here.ts:46/51/60`, `open-tags.ts:10/34`, `realtime/own-entry.ts:15`, `find-colleague.ts:38`, `checkin-popup.ts`, `chat/bubbles.ts`, `lottery/winner-moment.ts`, `sprites/remote.ts`.
   - In `src/ui`, only `CheckinPage.tsx:591` (`ownSeatId: my.seatId`), plus whatever `pnpm typecheck` finds. `WalkWho.ownSeatId` and `remote.ts` already accept null.
5. **The presence stamp type is declared three times:** `{id, seatId, checkedInAt}` appears in `server/positions/positions.ts:29`, `server/realtime/positions.ts:22` and `lib/lottery/near.ts:28,30`. The comparison is also written twice (`sameActive` and inline in `memberTile`). The `roomId` key has to be added to all of them, or an older position will match a check-in in a different room.
6. **The schema protects the joins.** The composite FK `(org_id, seat_id, room_id)` and the check `seat_id is null or room_id is not null` mean a seated row's room always equals its seat's room, so joining `rooms` on `p.room_id` gives the same result for seated rows. Deleting a seat still cascades, so `recent` in `getMyPresence` gains no orphan history rows.

### Recommendations
- **R-a (one source for the rule):** make `activeWhere` the only SQL text and require callers to provide the `r` alias. Either:
  - make `PRESENCE_FROM` mandatory for every presence read (preferred), or
  - add an explicit `activeWhereFrom({p, s, r})`.

  For `update … from` (status, end), use `from rooms r left join seats s …` plus `r.id = p.room_id`, keeping org_id on every join (R6).

  Change `isActive` to take `{seatId: string|null, roomLobby: boolean, seatOccupantId}` and implement `seatId === null ? roomLobby : occupant === member`. Its comment should point to `sql.ts`, as it does now. Add unit cases for: lobby with no seat (true), no seat in a non-lobby room (false, AC "never active"), and seated rows unchanged (AC "seated unchanged").
- **R-b (DTOs):** change only `seatId: string | null` and `seatCode: string | null` in `types.ts`. Do not add a per-member `roomId`, unless the plan explains why the existing top-level one is not enough. Change `ActiveRef` to `{roomId; seatId: string|null}`. `decideMove` already handles it (`t.id === null` is never true).
- **R-c (narrowing only):** each `src/lib` and `src/ui` consumer gets a guard that skips rows with no seat: `if (m.seatId === null) continue`, or `filter((m): m is Seated => m.seatId !== null)` using a `SeatedMember` type exported from `types.ts`. This keeps today's behaviour, because no seatless rows exist before SIM-228. Lobby rendering is left to SIM-229.1. The plan should list each guard so the reviewer can check that the change stays in scope (R4).
- **R-d (presence stamp):** add `src/lib/presence/stamp.ts` with `PresenceStamp = {id, roomId, seatId: string|null, checkedInAt}` and `samePresence(a,b)`, and use it in `server/positions`, `server/realtime/positions` and `lib/lottery/near`. This satisfies the positions-key AC in one place, and the dependency stays inside R1 (lib → lib, server → lib).
- **R-e (AC1 check):** add a plan step that greps `src/server/**` for `s.room_id` and `from seats s` near the word `presence`. Every match should be removed or justified, for example the seat lookup in `presence.ts:362` or `members/manage.ts`, which read seats, not presence.

### Risks
- A caller that is missed but uses an inner `join seats` keeps working for seated rows, so the tests pass and only lobby rows are lost. The AC-3 DB tests need to cover each entry point, including emotes, lounge and lottery near, not only end/disable/status.
- `read.ts` sorts by `s.code`; Postgres puts nulls last in ascending order, which is acceptable.
- `presence.room_id` stays nullable until SIM-230. An inner join to rooms on `p.room_id` would drop any row with a null room id. The check constraint and the trigger should prevent such rows, but a seatless row with a null room is possible until SIM-230. Treat it as a data error.
- An `apiFetch` re-send is unaffected (no change to the auth path, R7).

### Open questions
1. The ticket says "`roomId` added". Does that mean `RoomPresenceMember` too? I recommend no (Finding 3).
2. Can the shared `SeatedMember` type guard live in `src/lib/presence/types.ts`, or does it belong in SIM-229.1?
3. Is the `presence_org_room_date_idx` index enough for `read.ts`, which now filters on `p.room_id`? I expect yes, but an EXPLAIN in a DB test would confirm it.
