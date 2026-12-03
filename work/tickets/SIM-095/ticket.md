# SIM-095: Export lists as .xlsx in addition to CSV

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | S |
| Areas | api |
| Gate | none |
| Depends on | — |
| Needs Ming | M-114 |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

> **Idea, parked.** Recorded from the 2026-12-02 brainstorm session; not to be built yet. Ming decides scope (M-114),
> then the ticket is refined (scope, acceptance criteria, possibly a split) before `/run`.

## Goal
Users who export lists today as CSV (D27) can choose .xlsx so the file opens cleanly in Excel with Vietnamese text and column types.

## Scope reference
§9 Non-goals: `.xlsx` export (CSV is in v1, D27); §10 Later candidates. Needs Ming's decision.

## Scope
- An .xlsx option next to every existing CSV export, same columns and permissions.

## Out of scope
- Styled reports, charts, scheduled exports.

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] Each CSV export offers .xlsx with the same columns, filters and role checks.
- [ ] Vietnamese text and dates open correctly in Excel.
- [ ] Unit tests cover the sheet writer.

## Technical notes
- Needs an .xlsx writer dependency (stack change → Ming); or check whether a UTF-8 BOM on the CSV is enough.

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
- 2026-12-03 Ming (M-114): drop it — CSV is enough (it already has a UTF-8 BOM, Excel opens Vietnamese correctly). D120. Removed from the board.
—

## Handoff
- 2026-12-03 — claude — dropped (D120); row removed from the board.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-114.
