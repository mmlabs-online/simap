# SIM-098: Dashboard seat-usage history and trends

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | L |
| Areas | architecture, db, api, ui, ux |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-117 |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

> **Idea, parked.** Recorded from the 2026-12-02 brainstorm session; not to be built yet. Ming decides scope (M-117),
> then the ticket is refined (scope, acceptance criteria, possibly a split) before `/run`.

## Goal
Managers see how seat occupancy changed over time (daily snapshots, charts per room) to plan capacity.

## Scope reference
§9 Non-goals: analytics beyond DSH-01; §10. Presence must never feed reporting (D78), so this uses seat assignment only. Needs Ming's decision.

## Scope
- Daily snapshot of assigned/free seats per room (no cron today: decide how snapshots are taken).
- A chart on the Dashboard for Manager+.

## Out of scope
- Presence-based attendance (forbidden by D78), scheduled reports, exports.

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] A daily snapshot of seats per room and status is stored org-scoped.
- [ ] Manager+ see a trend chart per room and for the org; Users do not.
- [ ] No presence data is read (D78).

## Technical notes
- No background jobs exist (PRE-08 notes 'no cron'): snapshot strategy is the key open question. Size L: split before /run.

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
—

## Handoff
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-117.
