# SIM-116: Browse a room with no seat from the welcome card; My Portal and search links to the check-in map

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-114 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | — |

## Goal
A member with no seat can browse rooms and request one from the map; every "view on map" link goes to the check-in view.

## Scope reference
`docs/spec-v1.md` D108 sections: PRE-02 (browse exception), POR-02 ("View on map", empty state), DSH-02 (seat search result link); D108 (1).

## Scope
- PRE-02 no-seat state: "Request a seat" opens the browse view (first open room by code).
- POR-02 "View on map" and its empty state, DSH-02 seat result links → `/checkin?room=&seat=`.

## Out of scope
- The welcome card for members with a seat (D99 unchanged).

## Acceptance criteria
- [ ] A member with no seat clicks "Request a seat" and sees the first open room's map with switcher, request and chat, and no Check in button.
- [ ] A member with no seat arriving with `?room=` browses that room directly.
- [ ] If the org has no open room, the empty state stays and "Request a seat" is hidden.
- [ ] My Portal "View on map" and the empty state, and search seat results, link to `/checkin?room=<code>&seat=<code>` for every tier (Users never to `/rooms`).
- [ ] The PNG layout export (DSH-02) is offered from the check-in map.

## Technical notes
- Files: `src/ui/checkin/CheckinWelcome.tsx`, `src/ui/portal/**`, `src/ui/search/**`.
- Risks / open questions: none open.

## Test plan
- Unit: welcome state per seat/no seat; link targets.
- Manual: check User, Manager and Admin at desktop and 390 px.

## Notes / answers from Ming
- 2026-12-03: Ming accepted the role split ("đồng ý tất cả"), D108.

## Handoff
