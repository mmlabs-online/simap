# SIM-097: Only Admins can deactivate or reactivate an Admin

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | S |
| Areas | api, security |
| Gate | none |
| Depends on | — |
| Needs Ming | M-116 |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

> **Idea, parked.** Recorded from the 2026-12-02 brainstorm session; not to be built yet. Ming decides scope (M-116),
> then the ticket is refined (scope, acceptance criteria, possibly a split) before `/run`.

## Goal
Close the M-23 risk: a Manager can no longer deactivate an Admin, so the org cannot lose all its Manager+ members without a DB edit.

## Scope reference
MEM-01 Manage members; SIM-011 security review (assumption A4), `work/ming-todo.md` M-23 option 'Admin-only'. Needs Ming to pick this option in M-23.

## Scope
- Server check on deactivate/reactivate: target is Admin → actor must be Admin.
- UI hides the action for Managers on Admin rows.

## Out of scope
- Last-Admin protection beyond this rule, a recovery runbook (the other M-23 options).

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] A Manager deactivating or reactivating an Admin gets 409/422 `not_allowed` before any write.
- [ ] An Admin can still deactivate and reactivate Admins.
- [ ] The UI does not offer the action to Managers on Admin rows.
- [ ] Tests cover both roles.

## Technical notes
- Spec MEM-01 text needs a one-line amendment if Ming chooses this.

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
—

## Handoff
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-116.
