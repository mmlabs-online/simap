# SIM-116: Request-a-seat card and browse view for members with no seat; My Portal and search links to the check-in map

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-114 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/235 |

## Goal
A member with no seat gets a Request-a-seat card in place of the welcome card, then browses a room and requests a seat from the map; every "view on map" link goes to the check-in view.

## Scope reference
`docs/spec-v1.md` D108 sections: PRE-02 (Request-a-seat card, browse view; D109 (2)), POR-02 ("View on map", empty state), DSH-02 (seat search result link); D108 (1).

## Scope
- PRE-02 Request-a-seat card (D109 (2)) replacing the no-seat empty state; "Choose a seat" opens the browse view of the chosen room.
- POR-02 "View on map" and its empty state, DSH-02 seat result links → `/checkin?room=&seat=`.

## Out of scope
- The welcome card for members with a seat (D99 unchanged).

## Acceptance criteria
- [ ] A member with no seat sees the Request-a-seat card on arrival: "Your next quest: get a seat" tag, pixel character, "Welcome, <name>", a labelled dropdown of every open room (default: the `?room=` room when open, else the first open room by code), their pending requests, and "Choose a seat".
- [ ] "Choose a seat" opens the browse view of the chosen room (switcher, request, chat, no Check in), with the `?seat=` seat's detail open when the link named one.
- [ ] With no open room, the card says "There are no rooms yet." with no dropdown or button.
- [ ] My Portal "View on map" and the empty state, and search seat results, link to `/checkin?room=<code>&seat=<code>` for every tier (Users never to `/rooms`).
- [ ] ~~The PNG layout export (DSH-02) is offered from the check-in map.~~ Moved to SIM-116b (Ming, 2026-12-03, batch Q3).

## Technical notes
- Files: `src/ui/checkin/CheckinWelcome.tsx`, `src/ui/portal/**`, `src/ui/search/**`.
- Risks / open questions: none open.

## Test plan
- Unit: welcome state per seat/no seat; link targets.
- Manual: check User, Manager and Admin at desktop and 390 px.

## Notes / answers from Ming
- 2026-12-03: Ming accepted the role split ("đồng ý tất cả"), D108.
- 2026-12-03: D109 (2): Request-a-seat card replaces the no-seat empty state.
- 2026-12-03 Ming: "duyệt hết; cho merge cả 5; các câu theo mặc định" — Plan approved (2026-12-03, batch 2026-12-03-1). Merge approved (2026-12-03, batch 2026-12-03-1). Q3: AC5 (PNG layout export from the check-in map) moves to follow-up ticket SIM-116b and is dropped from this ticket.

## Handoff

### 2026-12-03 — claude — DONE (PR #235)
- Agent calls: 4, tokens ~199k (implementer×2 opus 77k+31k, reviewer×2 opus 57k+33k); consult/plan in the batch PLAN phase.
- Done: Request-a-seat card and browse view, check-in links for every tier; review REWORK attempt 1 (rooms error → endless skeleton), fixed with `checkinViewChoice`, PASS attempt 2; PR https://github.com/mmlabs-online/simap/pull/235.
- In progress / next: CI, then batch merge rule (medium, merge approved) → SIM-118.
- Gotchas: one unexplained `pnpm test` exit 1 during rework, not reproduced in 5 runs. AC5 moved to SIM-116b.
