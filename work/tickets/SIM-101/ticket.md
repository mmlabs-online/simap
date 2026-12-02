# SIM-101: Mention members in room chat with @name

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | M |
| Areas | ui, ux, api, db |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-120 |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

> **Idea, parked.** Recorded from the 2026-12-02 brainstorm session; not to be built yet. Ming decides scope and the open questions (M-120),
> the spec is amended where needed, then the ticket is refined (scope, acceptance criteria, possibly a split) before `/run`.

## Goal
Typing @ in the chat composer suggests org members; a sent mention is highlighted in the message, and the mentioned member sees it highlighted for them, so a message can be aimed at someone.

## Scope reference
PRE-08 Room chat. Requested by Ming in the 2026-12-02 brainstorm. Amends PRE-08 'Plain text, no markdown' (mentions become the one rendered token). Spec change needed.

## Scope
- @ autocomplete over the org's active members (name, avatar).
- Mentions stored as member ids with the message (so renames and duplicate names stay correct), rendered as a highlighted @Display name.
- A message that mentions the viewer is visibly marked for them.

## Out of scope
- @room / @everyone, mentions in other places, notifications (SIM-102).

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] Typing @ plus letters lists matching active members of the org; keyboard (arrows, Enter, Esc) and touch work.
- [ ] On post the server validates mentioned ids belong to the org (R6) and stores them; unknown ids are refused with 422.
- [ ] Messages render mentions as highlighted @names from current display names; a mention of the viewer is highlighted differently.
- [ ] An unsent message (D94) drops its mentions.

## Technical notes
- Storage (table or column) needs a migration, hence High path. Open: limit of mentions per message; can a User mention any member (D69 visibility)?

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
—

## Handoff
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-120.
