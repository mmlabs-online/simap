# SIM-091: Find a colleague on the room map

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | — |
| Needs Ming | M-110 |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

> **Idea, parked.** Recorded from the 2026-12-02 brainstorm session; not to be built yet. Ming decides scope (M-110),
> then the ticket is refined (scope, acceptance criteria, possibly a split) before `/run`.

## Goal
From the check-in view, a member searches a colleague by name and the map switches to their room, pans to their seat and highlights it, showing whether they are checked in today.

## Scope reference
Extends PRE-06 and DSH-02 (search). Not an explicit spec item; needs Ming's scope decision.

## Scope
- A search box on the check-in view (member names of the org).
- Selecting a result switches room if needed, pans/zooms to the seat and highlights it briefly.
- Shows 'checked in' or 'not in today' from existing presence data.

## Out of scope
- Directions or paths between seats, members without a seat (shown as 'no seat').

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] Typing part of a name lists matching members of the org (existing APIs, org-scoped).
- [ ] Choosing a member with a seat opens their room, centres the map on the seat and highlights it.
- [ ] A member with no seat shows a clear 'no seat' message.
- [ ] Works with keyboard and at 390 px.

## Technical notes
- Check whether existing member/search APIs are enough; respect D69 visibility rules for Users.

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
—

## Handoff
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-110.
