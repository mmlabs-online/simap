# SIM-094: Bulk import rooms and seats from CSV/Excel

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | L |
| Areas | api, ui, ux, db |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-113 |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

> **Idea, parked.** Recorded from the 2026-12-02 brainstorm session; not to be built yet. Ming decides scope (M-113),
> then the ticket is refined (scope, acceptance criteria, possibly a split) before `/run`.

## Goal
An Admin uploads a CSV (or .xlsx) file to create many rooms and seats at once, with a preview and per-row errors before anything is saved.

## Scope reference
§9 Non-goals: bulk CSV/Excel import is a later candidate (§10). Needs Ming's decision to move it up.

## Scope
- A template file; upload; dry-run preview with row errors; confirm to apply in one transaction.
- Uses the same validators as the single create forms (ROO, SEA).

## Out of scope
- Importing members, devices or layouts; updating existing rows (create only unless Ming decides).

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] Admin-only; other roles get 403 from the auth wrapper.
- [ ] A dry run reports every invalid row with the reason and writes nothing.
- [ ] Confirming creates all rows in one transaction or none.
- [ ] Seat codes follow ROO-02 sequence rules; duplicates are reported.

## Technical notes
- Size L: split before /run. .xlsx parsing needs a new dependency (stack change → Ming).

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
—

## Handoff
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-113.
