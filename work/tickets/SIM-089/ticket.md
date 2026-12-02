# SIM-089: Presence status on the map (busy, in a meeting, at lunch)

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | M |
| Areas | ui, ux, api, db |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-108 |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

> **Idea, parked.** Recorded from the 2026-12-02 brainstorm session; not to be built yet. Ming decides scope (M-108),
> then the ticket is refined (scope, acceptance criteria, possibly a split) before `/run`.

## Goal
A checked-in member can set a short status (e.g. busy, in a meeting, at lunch) that colleagues see on their character and in the Online list, so they know whether to walk over.

## Scope reference
§10 Later candidates: presence social extras (PRE phase P3); not in v1. Builds on PRE-06. Needs Ming's scope decision (spec §10).

## Scope
- A fixed list of statuses (no free text), set from the check-in view while checked in.
- Shown as a small icon over the character on the room map and next to the name in the Online list.
- Status clears on check-out and at the end of the UTC+7 day (PRE-05).

## Out of scope
- Free-text or custom statuses, calendar-driven statuses, notifications.

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] A checked-in member can pick one status from a fixed list and clear it.
- [ ] Other members of the org see the status on the map and in the Online list within the PRE-06 refresh (poll or SSE signal).
- [ ] Status is cleared on check-out and at day end; a member who is not checked in cannot set one (422 `not_allowed`).
- [ ] Status is org-scoped and display-only (D78).

## Technical notes
- Storing the status needs a migration (column on the presence row, likely), hence High path. Open: the status list and icons.

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
—

## Handoff
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-108.
