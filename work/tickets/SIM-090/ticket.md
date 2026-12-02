# SIM-090: Emote reactions over characters on the room map

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | M |
| Areas | ui, ux, api |
| Gate | none |
| Depends on | — |
| Needs Ming | M-109 |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

> **Idea, parked.** Recorded from the 2026-12-02 brainstorm session; not to be built yet. Ming decides scope (M-109),
> then the ticket is refined (scope, acceptance criteria, possibly a split) before `/run`.

## Goal
Members can send a quick emote (wave, thumbs up, coffee…) that pops over their own character on the room map for a few seconds, as a light social signal.

## Scope reference
§10 Later candidates: presence social extras (PRE phase P3); not in v1. Reuses the PRE-08 bubble rules and the SSE signals (D93). Needs Ming's scope decision.

## Scope
- A small fixed emote palette on the check-in view, only while checked in.
- The emote shows over the sender's character for about 5 s, like chat bubbles (D101).
- Delivered through the existing room signal channel; nothing stored long-term.

## Out of scope
- Emotes aimed at another member, reactions on chat messages (PRE-08 forbids reactions unless Ming decides), sounds.

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] A checked-in member can send one emote from a fixed palette; it shows over their character for about 5 s for everyone viewing the room.
- [ ] Rate-limited per member (same style as chat rate limits).
- [ ] Not checked in → the control is hidden and the API refuses (422 `not_allowed`).
- [ ] Decorative only: no history, no unread count.

## Technical notes
- Decide whether an emote is stored at all (no migration if it travels only as a signal).

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
—

## Handoff
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-109.
