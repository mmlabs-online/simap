# SIM-092: Browse room chat history by day

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | S |
| Areas | ui, api |
| Gate | none |
| Depends on | — |
| Needs Ming | M-111 (done) |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

> **Idea, parked.** Recorded from the 2026-12-02 brainstorm session; not to be built yet. Ming decides scope (M-111),
> then the ticket is refined (scope, acceptance criteria, possibly a split) before `/run`.

## Goal
Members can scroll back through earlier days of a room's chat (within the chat retention), with a date divider per day, instead of seeing only recent messages.

## Scope reference
PRE-08 Room chat, 'History and retention'. Needs Ming's decision on how far back the panel loads.

## Scope
- Day dividers (UTC+7) in the chat list.
- 'Load earlier' paging back to the retention limit.

## Out of scope
- Search in chat, export, changing the retention period.

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] The chat list shows a divider for each UTC+7 day.
- [ ] Scrolling to the top (or a 'Load earlier' button) loads older messages page by page, org- and room-scoped.
- [ ] Paging stops at the retention limit with a clear end marker.
- [ ] Unread count and mark-read keep working.

## Technical notes
- Check the list API already supports a cursor; if not, add one (api).

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
- 2026-12-08 Ming (M-111): "Đóng, trùng PRE-08" — drop it: PRE-08 already ships 'Load older messages' paging to the 7-day limit, UTC+7 day separators and the end-of-history marker. Retention stays 7 days. D159. Removed from the board.

## Handoff
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-111.
- 2026-12-08 — claude — dropped (D159, duplicate of PRE-08); row removed from the board.
