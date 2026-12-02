# SIM-103: Show the unread chat count in the browser tab title

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | — |
| Needs Ming | M-122 |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

> **Idea, parked.** Recorded from the 2026-12-02 brainstorm session; not to be built yet. Ming decides scope and the open questions (M-122),
> the spec is amended where needed, then the ticket is refined (scope, acceptance criteria, possibly a split) before `/run`.

## Goal
When there are unread room chat messages, the browser tab title starts with the count, e.g. "(1) simap", so members notice new messages while working in another tab.

## Scope reference
PRE-08 'Read state and unread count'. Requested by Ming in the 2026-12-02 brainstorm. Amends PRE-08/D74 ('shown only for the room currently shown, no nav or badge'). Spec change needed.

## Scope
- Prefix the document title with (n) when n > 0; restore the plain title at 0.
- Kept up to date by the existing stream/poll; also counts while the browser tab is hidden.

## Out of scope
- Favicon badge (unless Ming wants it), counts on other pages than the check-in view (unless Ming decides).

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] With n unread messages the tab title reads "(n) <page title>"; at 0 the prefix disappears.
- [ ] The count updates within the stream/poll cadence, including while the tab is hidden.
- [ ] Reading the chat (read state advances) clears the prefix.
- [ ] Counts above 99 show as (99+).

## Technical notes
- Open: (1) which count: the shown room only (today's rule) or all rooms (new API), or only mentions (SIM-101); (2) only on the check-in view or on every page; (3) PRE-08 pauses polling and the stream while the tab is hidden, so a hidden-tab count needs a slower background refresh (a cadence change).

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
—

## Handoff
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-122.
