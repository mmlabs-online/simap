# SIM-114: Check-in view: `?room=`/`?seat=` links, every open room, Check in only where the member has a seat

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/231 |

## Goal
The check-in view can open any open room by link, and only offers Check in where the member has a seat.

## Scope reference
`docs/spec-v1.md` D108 sections: PRE-01 (URL parameters, room switcher, Check in button); D108 (1).

## Scope
- Read `?room=` and `?seat=`; unknown or disabled room falls back to the first-room rule.
- Hide the Check in button in rooms without the member's seat.

## Out of scope
- Seat panel actions (SIM-115).
- Welcome card browse mode (SIM-116).
- Deep link before today's check-in (SIM-118).

## Acceptance criteria
- [ ] `/checkin?room=<code>` opens that room; `&seat=<code>` also opens that seat's detail.
- [ ] An unknown or disabled room code falls back to the existing first-room rule without an error screen.
- [ ] The room switcher lists every open room of the org for every tier.
- [ ] The Check in button shows only in a room where the member has an assigned seat; Check out and the open tag are unchanged.
- [ ] Works at 390 px and by keyboard.

## Technical notes
- Files: `src/ui/checkin/{CheckinPage,CheckinView,CheckinButton}.tsx`, `src/lib/rooms/visibility.ts`.
- Risks / open questions: none open.

## Test plan
- Unit: URL parsing and fallback; button visibility per room.
- Manual: check User, Manager and Admin at desktop and 390 px.

## Notes / answers from Ming
- 2026-12-03: Ming accepted the role split ("đồng ý tất cả"), D108.
- 2026-12-03 Ming: "duyệt hết; cho merge cả 5; các câu theo mặc định" — Plan approved (2026-12-03, batch 2026-12-03-1). Merge approved (2026-12-03, batch 2026-12-03-1).

## Handoff

### 2026-12-03 — claude — DONE
- Agent calls: 3, ~106k tokens (planner×1 sonnet 47k, implementer×1 default 31k, reviewer×1 sonnet 27k)
- Done: batch 2026-12-03-1 ticket 1. Check in is hidden outside the member's seat rooms; `hasSeatInRoom` helper added. Review PASS on attempt 1. PR https://github.com/mmlabs-online/simap/pull/231 (merge approved in the batch, tier medium).
- In progress / next: CI, then the agent merges under the batch merge rule; then SIM-115.
- Gotchas: the manual 390 px / tier pass was not run (no browser here).
