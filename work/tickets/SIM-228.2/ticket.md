# SIM-228.2: Lobby API part 2: move room, provider lobby fallback, kiosk spawn fallback

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P1 |
| Size | M |
| Areas | api, db, security |
| Gate | plan-approval |
| Depends on | SIM-228 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | claude@2026-12-17T09:49Z |
| PR | — |

## Goal
Let a checked-in member move between a lobby and a room where they have a seat (or lobby to lobby) without checking out, route a seatless member's provider check-in to the default lobby, and give kiosk reach the spawn-tile fallback (PRE-16). Split from SIM-228 (Ming, batch 2026-12-17-6).

## Scope reference
docs/spec-v1.md PRE-16 *Move room*, *On the map*, *Entry points* (provider); PRE-03, PRE-04, PRE-09; D216; OQ-281, OQ-286, OQ-289. Plan sketch: work/tickets/SIM-228/plan.md (deferred part).

## Scope
- New `PUT /api/me/presence/room` (body `{roomId}`) and `moveRoom()`: lobby → seat room (lowest seat, D77), seat room → lobby, lobby → lobby; seat room → seat room stays 409 `already_checked_in`; 409 `not_checked_in`, 422 `no_seat_in_room`, 422 `room_disabled`, 409 `lobby_no_space`; same room 200 with no write; keeps `checked_in_at` and source; no points; audit `presence.move_room`; clears the PRE-09 position; signals both rooms. Lock order: member, then both rooms `for share` in one statement ordered by id.
- Provider check-in (PRE-04): a member with no seat anywhere in the org goes to the first open lobby by room code; none → `skip_no_seat`; a provider entry naming a lobby checks in there; points as for any first check-in.
- `lottery/near.ts` kiosk reach: with no stored position, a lobby member's spawn tile is the fallback tile.

## Out of scope
- UI (SIM-229.1, SIM-229.2).

## Acceptance criteria
- [ ] A lobby member moves to their seat room (lowest seat) and back without checking out; `checked_in_at` and source unchanged; no ledger row; one audit entry per move.
- [ ] Every refusal in Scope returns its code and status; never 401/403 after the auth wrapper (R7); moving to the current room writes nothing.
- [ ] Concurrent moves of two members across the same two rooms do not deadlock (DB test).
- [ ] A provider check-in of a member with no seat lands in the default lobby, or is skipped with no open lobby; a member with seats elsewhere stays `skip_no_seat`.
- [ ] Kiosk reach for a lobby member with no stored position uses the spawn tile.
- [ ] All reads and writes scoped by the token's `org` (R6).

## Technical notes
- Files: `src/server/presence/presence.ts`, `src/app/api/me/presence/room/route.ts`, `src/lib/validate/presence.ts`, `src/server/lottery/near.ts`, `src/ui/copy/audit.ts`, provider adapter (not `config.ts`).
- Uses SIM-228's `writeCheckIn(roomId, seatId|null)` and `spawnTile`.

## Test plan
- Unit: validators, refusal order.
- DB: `pnpm test:db` cases for each acceptance criterion.

## Notes / answers from Ming
- Split approved (2026-12-17, batch 2026-12-17-6). Provider "seatless member" = no seat anywhere in the org (default accepted).
- Plan approved (2026-12-17, batch 2026-12-17-7). Ming: "Approve and merge": provider lobby with no space → `skip_no_seat`; fallback tries only the first open lobby by code; same-room check before `room_disabled`.
- Merge approved (2026-12-17, batch 2026-12-17-7).

## Handoff
