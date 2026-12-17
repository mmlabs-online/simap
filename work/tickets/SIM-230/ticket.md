# SIM-230: Lobby contract migration: presence.room_id not null, drop the trigger

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | S |
| Areas | db |
| Gate | plan-approval |
| Depends on | SIM-228 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | — |

## Goal
Finish the expand/contract cycle once no running image writes presence without `room_id`: make it not null and drop the sync trigger (OQ-290).

## Scope reference
docs/spec-v1.md PRE-16 *Data* ("Contract steps … follow in a later migration"); OQ-290; R2.

## Scope
- `check (room_id is not null) not valid` → validate → `set not null` → drop the check.
- Drop the OQ-290 trigger and its function.
- Drop `presence_org_seat_date_idx` only if nothing uses it.

## Out of scope
- Any behaviour change.

## Acceptance criteria
- [ ] Runs only after an image with SIM-228 is live in production (recorded in the plan; Ming confirms).
- [ ] After the migration a presence insert without `room_id` is rejected (DB test).
- [ ] The trigger no longer exists; schema check updated.
- [ ] Current-image tests pass against the contracted schema.

## Technical notes
- Needs Ming: confirm the SIM-228 image is deployed before running.

## Test plan
- Unit: Vitest for new pure logic (rules, spawn pick, validators).
- DB: `pnpm test:db` cases for every acceptance criterion that touches SQL.
- Manual: check-in view in dev with a lobby room and a seatless member.

## Notes / answers from Ming
—

## Handoff
