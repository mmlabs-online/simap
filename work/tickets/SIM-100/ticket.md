# SIM-100: Emoji picker in the room chat composer

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | — |
| Needs Ming | M-119 |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

> **Idea, parked.** Recorded from the 2026-12-02 brainstorm session; not to be built yet. Ming decides scope and the open questions (M-119),
> the spec is amended where needed, then the ticket is refined (scope, acceptance criteria, possibly a split) before `/run`.

## Goal
Members can insert emoji into a chat message from a picker button next to the composer, instead of relying on the OS emoji keyboard.

## Scope reference
PRE-08 Room chat, 'Message body' (emoji already allowed in the body, D92). Requested by Ming in the 2026-12-02 brainstorm. The composer layout (one row, D94/SIM-085) gains an emoji button.

## Scope
- An emoji button on the composer row opens a picker; choosing an emoji inserts it at the cursor.
- A small curated set (e.g. recent + a few categories) that fits the 390 px panel.

## Out of scope
- Reactions on messages (PRE-08: no reactions), custom or org emoji, emoji shortcodes like :smile: (unless Ming wants them).

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] The composer shows an emoji button labelled for screen readers; the picker opens and closes by mouse, keyboard and touch.
- [ ] Choosing an emoji inserts it at the cursor and keeps focus in the field; the body limits (500 code points) still apply.
- [ ] Works at 390 px and in both themes.
- [ ] UI copy lives in `src/ui/copy/`.

## Technical notes
- Open: a hand-built small set (no dependency) vs an emoji picker library (new dependency = stack change, Ming decides). Recently used emoji could live in localStorage.

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
—

## Handoff
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-119.
