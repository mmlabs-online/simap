# SIM-115: Check-in seat panel: request and cancel in place, "Manage seat" for Manager+

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-114 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/233 |

## Goal
A User does everything they need with a seat from the check-in map: see full detail, request an empty seat, cancel their pending request.

## Scope reference
`docs/spec-v1.md` D108 sections: SEA-05, REG-01; D108 (1), (5); D21, D23.

## Scope
- Full SEA-05 detail on the check-in panel.
- "Request this seat" / "Cancel request" in place for every tier.
- "Manage seat" link to `/rooms/<room>?seat=<seat>` for Manager+; remove the "open in room page" link.

## Out of scope
- Assign, tags and "cannot seat" on the check-in panel (they stay on Rooms).

## Acceptance criteria
- [ ] The check-in seat panel shows the same detail as the room detail panel (SEA-05, DEV-12 rules for Users).
- [ ] On an empty seat, any member can request it; a pending own request shows "Cancel request"; errors (occupied, duplicate) show inline.
- [ ] Users see no link to `/rooms`; Manager and Admin see "Manage seat" linking to `/rooms/<room>?seat=<seat>`.
- [ ] After a request or cancel the panel and the map refresh without a page reload.
- [ ] Keyboard and screen reader labels on every action.

## Technical notes
- Files: `src/ui/checkin/CheckinPage.tsx`, `src/ui/seats/{SeatDetailPanel,SeatActions}.tsx`, `src/ui/copy/`.
- Risks / open questions: none open.

## Test plan
- Unit: actions per tier and seat state.
- Manual: check User, Manager and Admin at desktop and 390 px.

## Notes / answers from Ming
- 2026-12-03: Ming accepted the role split ("đồng ý tất cả"), D108.
- 2026-12-03 Ming: "duyệt hết; cho merge cả 5; các câu theo mặc định" — Plan approved (2026-12-03, batch 2026-12-03-1). Merge approved (2026-12-03, batch 2026-12-03-1). Q1: Manager and Admin also get Request/Cancel on the check-in panel (REG-02 wording follow-up). Q2: pending request read client-side from `/api/requests/mine?limit=100`, no server change.

## Handoff

### 2026-12-03 — claude — DONE (PR #233)
- Agent calls: 2, tokens ~123k (implementer×1 opus 69k, reviewer×1 opus 53k); consult/plan in the batch PLAN phase.
- Done: request/cancel in place and "Manage seat" on the check-in seat panel; review PASS attempt 1; PR https://github.com/mmlabs-online/simap/pull/233.
- In progress / next: CI, then batch merge rule (medium, merge approved) → SIM-116.
- Gotchas: no RTL/jsdom; component tests use renderToStaticMarkup. REG-02 wording follow-up. A2 paging limit (100).
