# SIM-227: Presence reads the room from presence.room_id

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P1 |
| Size | M |
| Areas | db, architecture |
| Gate | plan-approval |
| Depends on | SIM-226 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | claude@2026-12-17T07:39Z |
| PR | — |

## Goal
Make every presence query take the room from `presence.room_id` and accept a null seat, so lobby rows are never silently dropped by a join through `seats`.

## Scope reference
docs/spec-v1.md PRE-16 *Data*, PRE-03, PRE-05; D216; architect consult 2026-12-17 (blast radius).

## Scope
- `src/server/presence/sql.ts`: `PRESENCE_FROM` joins rooms on `(org_id, room_id)` and left-joins seats; new active rule `work_date = today and checked_out_at is null and ((seat_id is null and r.lobby) or s.occupant_id = member_id)`; `src/lib/presence/rules.ts` `isActive` mirrors it.
- Callers with their own `from seats s`: `end.ts` (`endWhere`, `endPresenceForRoom`), `setPresenceStatus`, `rooms/disable.ts` impact count, `presence/read.ts`, `positions/positions.ts` (`Active` key gains `roomId`), `lottery/near.ts`, `emotes/emotes.ts`, `music/lounge.ts`.
- Presence DTO types: `seatId`/`seatCode` become nullable, `roomId` added; existing callers unchanged in behaviour.

## Out of scope
- Creating seatless rows (SIM-228).
- Client changes beyond type narrowing (SIM-229.1).

## Acceptance criteria
- [ ] No presence query in `src/server/**` derives the room through `seats.room_id` (grep check in the plan).
- [ ] For seated rows every existing unit and DB test passes unchanged.
- [ ] DB tests with a seatless lobby row (inserted directly): it is active, is ended by member deactivation, room disable and room delete with `system`, can set a status, and is counted in the disable impact preview.
- [ ] A seatless row in a room that is not a lobby is never active.
- [ ] Positions keyed by `(id, roomId, seatId, checkedInAt)`, so a position from an earlier room never comes back.

## Technical notes
- Files: see Scope; `src/lib/presence/types.ts`.
- Risk: any missed `from seats s` silently skips lobby rows; the plan lists each call site from the architect consult.

## Test plan
- Unit: Vitest for new pure logic (rules, spawn pick, validators).
- DB: `pnpm test:db` cases for every acceptance criterion that touches SQL.
- Manual: check-in view in dev with a lobby room and a seatless member.

## Notes / answers from Ming
- Plan approved (2026-12-17, batch 2026-12-17-5). Ming: "Approve with defaults": no per-member `roomId` on `RoomPresenceMember`; audit `meta.seat` kept as null for lobby rows; seatless members have no own seat in positions and kiosk reach without a stored position is 422 `too_far` (spawn fallback in SIM-228).

## Handoff
