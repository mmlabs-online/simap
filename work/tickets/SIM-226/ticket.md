# SIM-226: Lobby expand migration: rooms.lobby and presence.room_id

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | S |
| Areas | db, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/509 |

## Goal
Add the schema the lobby needs (PRE-16, D216) with an expand-only migration, so the next images can store seatless check-ins while the current image keeps working unchanged.

## Scope reference
docs/spec-v1.md §4 Room and Presence rows, PRE-16 *Data*; D216; OQ-290 (sync trigger); R2 (expand then contract).

## Scope
- `rooms.lobby boolean not null default false`.
- `presence.room_id uuid` backfilled from each row's seat's room; FK `(org_id, room_id) → rooms (org_id, id) on delete cascade`.
- Seat/room consistency: unique `seats (org_id, id, room_id)` and a presence FK `(org_id, seat_id, room_id) → seats` on delete cascade, replacing `presence_seat_fkey` (MATCH SIMPLE lets a null seat pass).
- A `before insert or update of seat_id` trigger that sets `room_id` from the seat when a seat is given (OQ-290).
- Index `presence (org_id, room_id, work_date)`.
- `presence.seat_id` drop not null.
- `pnpm schema:check` and `pnpm test:db` updated for the new columns, constraints and trigger.

## Out of scope
- Any read or write of `room_id` / `lobby` in app code (SIM-227, SIM-228).
- The Admin lobby switch (SIM-228 API, SIM-229.2 UI).
- Contract steps: `room_id` not null, dropping the trigger (SIM-230).

## Acceptance criteria
- [ ] The migration is forward-only and expand-only; the previous image passes its tests against the migrated schema.
- [ ] Every existing presence row has `room_id` equal to its seat's room after the migration.
- [ ] An insert or seat change through the old code path (no `room_id` given) gets the seat's room from the trigger (DB test).
- [ ] A presence row whose `room_id` differs from its seat's room is rejected by the composite FK (DB test).
- [ ] Deleting a seat still deletes its presence rows; deleting a room deletes its presence rows, including seatless ones (DB test).
- [ ] A presence row with `seat_id` null and a valid `room_id` can be inserted (DB test); no app code writes one yet.

## Technical notes
- Files: `db/migrations/<ts>_lobby_expand.sql`, schema check script, DB tests.
- First trigger in the repo (OQ-290 accepted it); keep it small and documented in the migration header.
- Small table: plain backfill and plain FK validation are fine (architect consult 2026-12-17).

## Test plan
- Unit: Vitest for new pure logic (rules, spawn pick, validators).
- DB: `pnpm test:db` cases for every acceptance criterion that touches SQL.
- Manual: check-in view in dev with a lobby room and a seatless member.

## Notes / answers from Ming
- Plan approved (2026-12-17, batch 2026-12-17-4). Ming: "Approve with defaults": 23514 for a cross-org/unknown seat; add `presence_seat_room_check`; a mismatched explicit room is rejected by the composite FK.

## Handoff

### 2026-12-17 — claude — DONE
- Agent calls: 5, tokens ≈ 250k total (database-optimizer×1 31k, planner×1 74k, implementer×1 61k, reviewer×1 53k, security-ai-generated-code-auditor×1 30k; subagent totals as reported)
- Done: expand migration `20261217120000_lobby_expand.sql`, schema-check stage 9 + 14a, 11 DB tests; reviewer PASS, security PASS (3 🟢). PR #509 (tier high).
- In progress / next: Ming merges PR #509 and checks the deploy; then SIM-227 (next batch).
- Gotchas: local Postgres needed a temporary login role (dropped); SIM-227/228 must always set `room_id` for seatless rows (no constraint until SIM-230).
