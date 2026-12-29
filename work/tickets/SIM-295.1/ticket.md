# SIM-295.1: Play the tug-of-war machine from the room map (GAM-21)

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-295 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | claude@2026-12-29T12:15:39Z |
| PR | — |

## Goal
A member near a free tug-of-war machine opens the game from the map.

## Scope reference
`docs/spec-v1.md`: GAM-21 *Play button*. D256, D257. Second slice of SIM-295 (its plan, *Split proposal*); no new scope.

## Scope
- The Play button on the nearest free machine, the mount of the sheet on the check-in page, focus after closing.

## Out of scope
- What others see (SIM-295); history and showing the switch (SIM-296).

## Acceptance criteria
- [ ] Play shows only on the near member's own screen, on the nearest free machine, also with several machines side by side.
- [ ] A busy machine offers no Play button; when its machine becomes busy the button moves to the next free one in reach, or goes.
- [ ] Nothing the member does on the map or in another room ends a running match or loses a result being sent.
- [ ] After the sheet closes, focus returns to the button, or to the map so that the arrow keys walk.
- [ ] Nothing shows while the game is off.

## Technical notes
- The decisions are settled in `work/tickets/SIM-295/plan.md`, *Split proposal*.
- Edits `RoomMap.tsx` and `CheckinPage.tsx`: do not build it together with another map ticket.

## Test plan
- Unit: nearest machine (ties, side by side, busy, out of reach), button, one kept sheet. Manual: demo map at 390 px and by keyboard.

## Notes / answers from Ming
Split from SIM-295 (2026-12-29) by the plan; the scope was approved with SIM-295 (D257).

## Handoff
