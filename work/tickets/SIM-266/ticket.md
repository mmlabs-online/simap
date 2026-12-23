# SIM-266: Pet battle on the room map (GAM-11)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-262, SIM-264, SIM-265.1 |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/586 |

## Goal
Everyone viewing the room sees open challenges and the two pets fighting on the arena.

## Scope reference
`docs/spec-v1.md` §6 GAM-11 *On the arena*, *Spectators*, *Reduced motion and accessibility*, *Performance*; VIS-08 *Drawing*; VIS-05. D236; OQ-351, OQ-354.

## Scope
- Open challenge label, fighting pets, names, HP, code-drawn move effects and the result on the arena.

## Out of scope
- Fighter's sheet (SIM-265), new pet frames, sounds, spectator bets.

## Acceptance criteria
- [ ] An open challenge shows on the arena with the challenger's name, pet and stake.
- [ ] During a match every viewer sees both pets on the arena and not beside their owners, with names and HP; the Butterfly and Admin-uploaded pets work too.
- [ ] Each round's moves play only after the round resolves; the losing pet lies down and the result is shown; afterwards both pets return to their owners.
- [ ] Spectators never see the stake during or after the match.
- [ ] If the arena is removed during a match, the pets return to their owners and the map keeps working.
- [ ] With reduced motion, moves and results are still icons and text; nothing flashes more than 3 times a second; the VIS-05 bar holds with one running match.

## Technical notes
- Files: `src/ui/roomlayout/` (`RoomMap.tsx`, pet drawing), `src/lib/sprites/pet.ts`. Hide the fighters' normal pets and their `PetHearts` buttons during the match.
- Verify on a dev demo page; the PR needs screenshots and a GIF.

## Test plan
- Unit: draw operations per phase, hidden follower pets, reduced motion.
- Manual: demo page with a small pet, a 32 × 48 pet and the Butterfly.

## Notes / answers from Ming
Ming 2026-12-23 (D236): tactical rock-paper-scissors, arena on the map, both sides stake cookies, all pets equally
strong. Same day: OQ-343 to OQ-356 accepted with their defaults and the eight tickets approved ("Duyệt và tạo 8 ticket").

- 2026-12-23 — Ming: "Duyệt hết, cho merge".
- Plan approved (2026-12-23, batch 2026-12-23-2)
- Merge approved (2026-12-23, batch 2026-12-23-2)

## Handoff

### 2026-12-23 — claude — DONE
- Agent calls: 9, tokens as reported (highest total seen of each resumed agent): consults 115k + 161k, planner 251k, implementer×3 361k, reviewer×3 270k after the second run
- Done: battle on the room map. Attempt 1 REWORK (battle start announced twice), attempt 2 REWORK (board covered both pets in small rooms on a phone), attempt 3 PASS.
- In progress / next: merge when CI is green (Ming approved), then SIM-267.
- Gotchas: name tags can cover the result line (Ming decides before battles are switched on); "0.0% of frames over 20 ms" is not proven, only that a match adds no measurable cost; two signed-in members and a real phone were not tested.
