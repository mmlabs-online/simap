# BUG-048: On wide screens the music volume card can cover the arena button

| Field | Value |
|---|---|
| Type | bug |
| State | CLOSED (won't fix, D250) |
| Severity | S3 |
| Priority | P2 |
| Size | XS |
| Areas | ui, ux |
| Gate | none |
| Found in | SIM-272 review (2026-12-23), at 1100 x 800 |
| Introduced in | SIM-265 (PR 583), when the arena got its button |
| Depends on | SIM-272 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | — |

## Report
The review of SIM-272 saw it in a browser. Ming, 2026-12-23: "Tạo hai ticket".

## Environment
- Check-in page, windows from 1024 px wide (`lg`), a room with music and an arena in the upper right of the map. Seen with a
  14 x 11 room against a faked server. Narrower windows were fixed in SIM-272.

## Steps to reproduce
1. Open the check-in page at 1100 x 800 in a room with the arena in the upper right and the volume card showing.
2. Let another member open a challenge, or stand near the arena.
3. Press **Accept** or **Battle**.

## Expected
- The whole button can be seen and pressed.

## Actual
- The volume card lies over the button, so a click reaches the card. Whether zooming or panning uncovers the button was not
  checked.
- Workaround: place the arena elsewhere, or use the keyboard.

## Root cause
Confirmed by the review: from `lg` up the block `data-map-top-right` in `src/ui/roomlayout/RoomMap.tsx` is an overlay in the
map's top right corner, above the map's own content.

## Scope
- From `lg` up the volume card never covers the arena button.

## Out of scope
- The layout below `lg` (SIM-272), and the zoom and lights controls.

## Acceptance criteria
- [ ] At 1024, 1100 and 1440 px, with the arena in the upper right, a click on the middle of the button reaches it at fit
      zoom, 1 and 3, far and near.
- [ ] A test fails on `main` before the fix and passes after, or the plan says why only a browser check can show it.
- [ ] Mute and the slider still work, also with the lights off, and with a "Now playing" line.
- [ ] The map does not get smaller or jump more than today; no change below `lg`.
- [ ] The PR shows screenshots.

## Technical notes
- Options for the plan: the card above the map at every width, as below `lg`, or in another place on the page. Moving the
  button is harder: the battle board and hearts already depend on its place (SIM-273).

## Notes / answers from Ming
- 2026-12-23 — Asked where the card should go on wide screens (left column above Chat, on the map with a changing corner, or as it is): "Giữ nguyên, bỏ ticket" (D250).

## Handoff
- 2026-12-23 — claude — Planned, then closed on Ming's answer; no code. plan.md records why a fixed corner cannot work in small rooms. Tokens: planner 126k.
