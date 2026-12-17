# SIM-228: Lobby API: check in without a seat, move room, lobby flag

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | api, db, security |
| Gate | plan-approval |
| Depends on | SIM-227 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/517 |

## Goal
Let any org member check in to a lobby without a seat and move between a lobby and their seat room without checking out, with the Admin lobby flag and its guards (PRE-16).

## Scope reference
docs/spec-v1.md PRE-16 *Setting*, *Check in*, *Move room*; PRE-03, PRE-04, PRE-05, ROO-01, ROO-03, LAY-02; D216; OQ-280, OQ-281, OQ-284, OQ-286, OQ-287, OQ-289.

## Scope
- Room PATCH `lobby` (Admin incl. D86; Manager 422 `not_allowed`; audited); 409 `room_has_seats` when the room has seats.
- Seat writes refused in a lobby with 422 `lobby_no_seats`: layout save, SEA-01, ROO-04 import, LAY-08 output.
- Check-in to a lobby: every tier with an active member record, seat null; D86 super-admin 422 `not_allowed`; 422 `room_disabled`; 409 `already_checked_in`; 409 `lobby_no_space`; idempotent re-check-in; PTS-04 points on the first check-in of the day.
- Move room (OQ-286): lobby → seat room (lowest seat code), seat room → lobby, lobby → lobby; seat room → seat room stays 409; 409 `not_checked_in`, 422 `no_seat_in_room`, 422 `room_disabled`, 409 `lobby_no_space`; keeps checked-in at and source, no points; audited `presence.move_room`; clears the position; signals both rooms.
- Unmark, disable and delete of a lobby end its check-ins with `system` (OQ-287).
- Provider check-in of a seatless member goes to the first open lobby by room code; skipped with none (OQ-281).
- Server spawn tile: nearest `door` entry, else a free walkable tile, deterministic per member.

## Out of scope
- UI (SIM-229.1, SIM-229.2).
- Seats in a lobby (OQ-280, phase 1).

## Acceptance criteria
- [ ] A User with no seat checks in to an open lobby and appears as active there with seat null; a second identical call returns 200 and writes nothing.
- [ ] Every refusal in Scope returns its code and status, and no 401/403 after the auth wrapper (R7).
- [ ] A move keeps `checked_in_at` and source, writes one audit entry and no ledger row; moving to the current room writes nothing.
- [ ] Marking a room with seats is refused; adding a seat to a lobby is refused on every seat write path.
- [ ] Unmarking, disabling or deleting a lobby ends its active check-ins with `system` in the same transaction.
- [ ] A provider check-in for a seatless member lands in the default lobby, or is skipped when the org has none.
- [ ] All reads and writes are scoped by the token's `org` (R6); another org's lobby is 404.

## Technical notes
- Files: `src/server/presence/**`, `src/server/rooms/**`, `src/server/seats/**`, layout save, provider adapter, `src/app/api/**` route handlers, `src/lib/validate/**`, `src/ui/copy/audit.ts`.
- If `src/server/presence/provider/config.ts` changes it is a High path (`**/config.*`).
- Lock order: member, then both rooms `for share` in id order (rooms.ts note).

## Test plan
- Unit: Vitest for new pure logic (rules, spawn pick, validators).
- DB: `pnpm test:db` cases for every acceptance criterion that touches SQL.
- Manual: check-in view in dev with a lobby room and a seatless member.

## Notes / answers from Ming
- Plan approved (2026-12-17, batch 2026-12-17-6). Ming: "Approve with defaults": split — this ticket covers the lobby flag, seat refusal, unmark ends check-ins, lobby check-in and the spawn tile; Move room, provider lobby fallback and kiosk spawn fallback moved to SIM-228.2.
- Merge approved (2026-12-17, batch 2026-12-17-6). Ming: "Merge 517 and run"; squash-merged by the agent.

## Handoff

### 2026-12-17 — claude — DONE
- Agent calls: 6, tokens ≈ 517k total (api-platform-engineer×1 54k, database-optimizer×1 50k, planner×1 147k, implementer×1 118k, reviewer×1 80k, security-ai-generated-code-auditor×1 68k; subagent totals as reported)
- Done: slice 1 (lobby flag, seat refusal, unmark ends check-ins, lobby check-in, spawn tile). Reviewer PASS, security PASS (3 🟢). PR #517 (tier medium).
- In progress / next: Ming merges PR #517; then SIM-228.2 (Move room, provider fallback, kiosk spawn fallback).
- Gotchas: DB consult misread `lobby_no_space` as a headcount cap (corrected: no free tile, OQ-289); `disable.db.test.ts` needs a superuser role locally.
