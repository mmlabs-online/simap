# SIM-272: Accept a pet battle from across the room by walking to the arena (GAM-09)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-266, SIM-270 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/593 |

## Goal
A member who sees an open challenge but stands far from the arena can go for it with one press.

## Scope reference
`docs/spec-v1.md` §6 GAM-09 *Where*, *Accept*; GAM-11 *On the arena*; PRE-16 (walking). D236, D245.

## Scope
- While another member's challenge is open, a checked-in member of that room sees the button from anywhere in the room.
- Far away, a press walks their own character to a free tile within 2 tiles of the arena, then opens the accept sheet.
- The spec text for GAM-09.

## Out of scope
- Accepting or fighting from far away: the server rule (within 2 tiles) stays.
- The **Battle** button for opening a challenge: still only near the arena.
- Notifications, and members who are not checked in or view another room: they only see the challenge.

## Acceptance criteria
- [ ] A checked-in member anywhere in the room sees a button on another member's open challenge; near the arena it is
      **Accept** as today.
- [ ] Pressing it from far away walks the character to the arena and opens the accept sheet on arrival. Nothing is staked
      before the member confirms.
- [ ] If the challenge ends on the way, the sheet does not open and the member sees why.
- [ ] If the member walks elsewhere on the way, the sheet does not open. If no free tile can be reached, a clear message
      says so.
- [ ] The challenger, a member already in a battle, and members who are not checked in here do not get the button.
- [ ] Works by keyboard, at 390 px, and with reduced motion.

## Technical notes
- Files: `arenaButton` in `src/lib/pet-battle/sheet.ts`, `src/ui/pet-battle/usePetBattle.ts`,
  `src/ui/roomlayout/ArenaOverlay.tsx`, the own-character walk in `src/ui/checkin/CheckinPage.tsx`,
  `src/lib/sprites/walk-path.ts`.
- The challenge itself is already shown to every viewer of the room (SIM-266).
- Risk: the server may still see the old position when the sheet opens; wait for the confirmed move.

## Test plan
- Unit: button rules, choice of the target tile, arrival, cancelled walk, challenge gone.
- Browser: walk and accept against faked reads, slow and lost answers.

## Notes / answers from Ming
- 2026-12-23 — Ming: "lời thách đấu sẽ hiện ngay cả khi không đứng gần, và animate lúc 2 con pet đấu nhau trên sàn kèm lượng máu".
- 2026-12-23 — Answer on members far away: "Bấm để đi tới sàn" (D245).
- 2026-12-23 — Plan approved (2026-12-23, batch 2026-12-23-3). Merge approved (2026-12-23, batch 2026-12-23-3). Ming: "Duyệt hết, cho merge"; plan questions by their defaults (D248).

## Handoff
- 2026-12-23 — claude — DONE: attempt 2 PASS (attempt 1: the volume card covered the button on phones; a weak arrival test). Tokens: planner 197k (with BUG-047), implementer 364k, reviewer 198k at attempt 1 (attempt 2 not known when this was written). Follow-ups are in the PR; they have no tickets yet.
