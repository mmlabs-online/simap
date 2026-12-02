# SIM-093: In-app notification centre (seat request decided, seat changed)

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | L |
| Areas | architecture, db, api, ui, ux |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-112 |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

> **Idea, parked.** Recorded from the 2026-12-02 brainstorm session; not to be built yet. Ming decides scope (M-112),
> then the ticket is refined (scope, acceptance criteria, possibly a split) before `/run`.

## Goal
Members get an in-app notification (bell with unread count) when their seat request is approved or rejected, or when their seat is assigned, moved or released by someone else.

## Scope reference
§9 Non-goals lists notifications; §10 Later candidates lists an in-app notification centre. Conflicts with v1 scope: needs Ming's decision to move it up (spec change).

## Scope
- A notifications table per org and member, written when REG requests are decided and seat assignments change.
- A bell in the shell with unread count; a list with mark-read.
- Delivered over the existing SSE signal (D93) with polling fallback.

## Out of scope
- Email or push, user notification preferences, digests.

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] Deciding a seat request creates a notification for the requester.
- [ ] Assigning, moving or releasing a member's seat by someone else creates a notification for that member.
- [ ] The bell shows the unread count; opening the list marks items read.
- [ ] All rows are org-scoped (R6); writes happen in the same transaction as the domain change.

## Technical notes
- Size L: split before /run (e.g. .1 DB + API, .2 bell UI, .3 more events). Retention to decide.

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
—

## Handoff
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-112.
