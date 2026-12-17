# Implementation log — SIM-227

## Attempt 1 — 2026-12-17

### Files touched
All files in the plan's table, as planned (server: `presence/{sql,presence,end,read}.ts`, `rooms/disable.ts`, `positions/positions.ts`, `realtime/positions.ts`, `lottery/near.ts`, `emotes/emotes.ts`, `music/lounge.ts`; lib: `presence/{rules,stamp,types,open-tags,status,seat-presence,whos-here}.ts`, `lottery/near.ts`, `lottery/winner-moment.ts`, `realtime/{emotes,own-entry}.ts`, `chat/bubbles.ts`, `sprites/remote.ts`; ui: `CheckinPage.tsx`, `useFindColleague.ts`).
Details worth noting:
- `presence.ts`: besides the planned `checkOut` / `setPresenceStatus` / `ActiveRow` changes, `moveSeat` answers 409 `not_checked_in` when the active row has no seat (plan assumption "moveSeat 409 for a lobby row"; typecheck needed the null guard).
- `CheckinPage.tsx`: `members` is a `useMemo` over `roomPresence.data` filtered by `isSeated`; the `move` prop (needs a non-null `ownSeatId`) is gated by `steer && my && my.seatId !== null`.

### Tests added / changed
- New: `src/lib/presence/stamp.test.ts`; `src/server/presence/lobby-read.db.test.ts` (L1-L11; L8 covers sendEmote, setOwnPosition, listRoomPositions; L9 calls `addToLounge` with an unknown track: the check-in gate passes when the answer is 404 `not_found`, and `checkKioskReach` without a stored position gives 422 `too_far`).
- New cases: `rules.test.ts` (3 isActive cases), `near.test.ts` (memberTile with another roomId, added to the stale-entry loop), `positions.unit.test.ts` (entry stamped with another room is dropped).
- Fixture-only edits: `rules.test.ts` (`ok` gains seatId/roomLobby), `near.test.ts` (`active.roomId`), `realtime/positions.test.ts`, `buy.db.test.ts` (`roomId` in stamp).

### Checks (actual output summary)
- format:check: exit 0 ("All matched files use the correct format.")
- typecheck: exit 0
- check:layers: "2499 files, no violations"
- test: exit 0
- test:db (local Postgres 16, temporary superuser login role, dropped afterwards): exit 0; `lobby-read.db.test.ts` 11 passed
- AC1 grep 1 (`s.room_id|join seats s|from seats s`): `sql.ts:10` (the left join) only, plus two non-presence-room hits: `positions.ts:48` (roomVersion seat stamp) and `presence.ts:363` (checkOut: seat-code lookup; the room now comes from `presence.room_id`).
- AC1 grep 2 (PRESENCE_FROM|activeWhere files): emotes.ts, positions.ts, lounge.ts, sql.ts, presence.ts, read.ts, disable.ts, lottery/near.ts (all in the Files table).
- AC1 grep 3 (`seat_id in \(select` in presence): no hit. disable.ts remaining hits are the device, request and seat counts and request reject.
- `rg "seatId: string; checkedInAt" src`: no hit.
- EXPLAIN of the read query: not run (optional).

### Out-of-plan files
- `src/lib/sprites/move-input.ts`: `type My` widened to `seatId: string | null` (`showSitHere`/`showBackToSeat` take `my` from `MyPresenceDto`; logic unchanged).
- `src/lib/presence/seat-presence.test.ts`, `whos-here.test.ts`, `src/lib/realtime/own-entry.test.ts`: type annotation `RoomPresenceMember` -> `SeatedMember` only (typecheck).

### Follow-ups (noticed, not done)
- SIM-229.1 removes the two `isSeated` filters and the `my.seatId !== null` gate.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --stat`.
