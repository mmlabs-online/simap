# GAME-030: Ephemeral room position API

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P1 |
| Size | M |
| Areas | api, security, architecture |
| Gate | none |
| Depends on | GAME-025 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-07 |
| Claimed by | claude@2026-12-07T13:28:41Z |
| PR | — |

Track: GAME (runs on `main`, D144). Branch `ticket/GAME-030` from `origin/main`; PR into `main`.

## Goal
The server holds each checked-in member's current room position in memory and lets members set their own and read the room's, safely and cheaply.

## Scope reference
Spec PRE-09 *Shared positions*; §4 Room position; OQ-120, OQ-125 (D152); R6, R7; D78; SYS-03 amended for positions. Decision D152.

## Scope
- In-memory `PositionStore` behind a small interface (`src/server/realtime/positions.ts` or similar), keyed org + room, value: tile, sit spot, work date, layout version, updated at.
- `POST` own position (destination tile + optional sit spot, or reset to seat) and `GET` the room's positions, via the existing auth wrapper; org-scoped.
- Validation: active check-in in that room (409 `not_checked_in` / 422 `not_checked_in_here`), destination valid on the saved layout via the GAME-025 lib (422 `position_invalid`); rate limit 5/s and 60/10 s per member (429 `too_many_moves`) as constants.
- Clearing: check-out, check-in, move seat, end of presence (lazy filter against active presence), older work date, layout version change, 60 s after the member's last room stream closes.
- No audit row, no logs of member + position, never exported.

## Out of scope
- Signalling viewers (GAME-031).
- Sit spot arbitration (GAME-033).

## Acceptance criteria
- [ ] Only the member's own position can be written, only while checked in to that room; every refusal uses the stated domain codes, never 401/403 after the wrapper.
- [ ] Another org's room returns 404; reads never return another org's members.
- [ ] An invalid destination (blocked, out of bounds, another member's seat spot) is refused with 422 `position_invalid`.
- [ ] Positions disappear after check-out, a new work date, a layout save or 60 s without a room stream.
- [ ] Above 5 writes/s or 60/10 s the write gets 429 `too_many_moves` and nothing changes.

## Technical notes
- Files: `src/server/realtime/positions.ts`, `src/app/api/rooms/[id]/position(s)/route.ts`, `src/lib/validate/position.ts`, tests.
- Risks: must not edit `src/server/http/**` or add env names (would make it High); single-process assumption (one container, same as the D93 hub).

## Test plan
- Unit: store, validation, rate limit, clearing with a fake clock.
- DB: route test for check-in checks (`pnpm test:db`).

## Notes / answers from Ming
- Plan approved (2026-12-07, batch 2026-12-07-3)
- Merge approved (2026-12-07, batch 2026-12-07-3)
- Batch questions 4–7: defaults (Ming, 2026-12-07: "duyệt hết; cho merge GAME-029…033; câu hỏi theo mặc định")

## Handoff
