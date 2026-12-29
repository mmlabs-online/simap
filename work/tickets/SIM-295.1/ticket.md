# SIM-295.1: Play the tug-of-war machine from the room map (GAM-21)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-295 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/631 |

## Goal
A member near a free tug-of-war machine opens the game from the map.

## Scope reference
`docs/spec-v1.md`: GAM-21 *Play button*. D256, D257. Second slice of SIM-295 (its plan, *Split proposal*); no new scope.

## Scope
- The Play button on the nearest free machine, the mount of the sheet on the check-in page, focus after closing.

## Out of scope
- What others see (SIM-295); history and showing the switch (SIM-296).

## Acceptance criteria
- [x] Play shows only on the near member's own screen, on the nearest free machine, also with several machines side by side.
- [x] A busy machine offers no Play button; when its machine becomes busy the button moves to the next free one in reach, or goes.
- [x] Nothing the member does on the map or in another room ends a running match or loses a result being sent.
- [x] After the sheet closes, focus returns to the button, or to the map so that the arrow keys walk.
- [x] Nothing shows while the game is off.

## Technical notes
- The decisions are settled in `work/tickets/SIM-295/plan.md`, *Split proposal*.
- Edits `RoomMap.tsx` and `CheckinPage.tsx`: do not build it together with another map ticket.

## Test plan
- Unit: nearest machine (ties, side by side, busy, out of reach), button, one kept sheet. Manual: demo map at 390 px and by keyboard.

## Notes / answers from Ming
Split from SIM-295 (2026-12-29) by the plan; the scope was approved with SIM-295 (D257).

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 6, tokens as reported (highest total of a resumed agent): planner×1 sonnet 266k, implementer×3 287k, reviewer×2 276k
- Done: Play button, one sheet for the page, focus, pet battle pop-ups wait; review REWORK on attempt 1 (Play covered Buy on a phone), PASS on attempt 2; its should-fix made in 2b, not reviewed again.
- In progress / next: Ming merges; SIM-296 is the last ticket of the game.
- Gotchas: SIM-296 flips `TUG_AVAILABLE`; the double name on a busy machine is still open for Ming.
