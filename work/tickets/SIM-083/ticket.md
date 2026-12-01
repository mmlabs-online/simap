# SIM-083: Chat speech bubbles on the room map

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-082 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-01 |
| Claimed by | claude@2026-12-01T07:11Z |
| PR | — |

## Goal
New chat messages appear briefly above the sender's character on the check-in map.

## Scope reference
`docs/spec-v1.md` §6 PRE-08 (Polling and speech bubbles), PRE-07 (characters). Decisions: D92, D91.

## Scope
- Bubble overlay on the check-in map for messages that arrive by poll.

## Out of scope
- Bubbles on `/rooms/<code>` or the layout editor.

## Acceptance criteria
- [ ] A message that arrives by poll shows a bubble above its sender's character for about 5 s; messages from the
      initial load do not.
- [ ] The bubble shows the first ~40 characters, then "…".
- [ ] One bubble per person; a newer message replaces the older bubble.
- [ ] No bubble when the sender is not present on the map.
- [ ] Bubbles stay readable at every zoom, including fit zoom below 1.0× (D91); no animation under reduced motion;
      hidden from screen readers (the chat list carries the text).

## Technical notes
- Files: `src/ui/roomlayout/**` overlay, `src/ui/checkin/**`, a pure helper in `src/lib/` for truncation and selection.
- Open (plan gate): whether the sender's own message shows a bubble (the spec says only poll arrivals).

## Test plan
- Unit: truncation (code points, Vietnamese diacritics, emoji), bubble selection and expiry.
- Manual: two browsers, zoom below 1.0×.

## Notes / answers from Ming
Ming agreed every PRE-08 point in the 2026-12-01 brainstorm (D92).

## Handoff
