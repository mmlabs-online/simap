# SIM-275: Varied pet battle attacks that touch the other pet (GAM-11)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-273 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/595 |

## Goal
Fights look different from round to round, and the pets really hit each other instead of stopping short.

## Scope reference
`docs/spec-v1.md` §6 GAM-11 *The fight*, *Reduced motion and accessibility*, *Performance*. D245, D247, D248, D249.

## Scope
- A few attack styles (for example a headbutt, a jump onto the other pet, a dash past and back). Each round uses one of them,
  picked at random and not tied to the move. Every viewer sees the same style for the same round.
- The winning pet touches the other one, whatever the size of both pets. A small impact spark shows at the contact.
- The losing pet is thrown up and back, then returns to its place. On a tie both bump in the middle and bounce back.
- The spec text for GAM-11.

## Out of scope
- New pet frames: the existing frames and code-drawn effects only, so every pet works.
- Rules, times (the hit stays at about 1.25 s, the reveal at 2 s), hearts and board, sounds, idle bouncing.
- A winner's celebration, wrestling in a dust cloud.

## Acceptance criteria
- [ ] At least three styles are easy to tell apart; over a match they vary, and two rounds in a row do not use the same one.
- [ ] Reloading, arriving late or watching on another device shows the same style for a round. The style tells nothing about
      a move before the round resolves.
- [ ] At the hit the two pets touch in every pairing of small, large, flying and uploaded pets, on both sides, and neither
      pet's face is hidden.
- [ ] The loser is thrown up and back and stays inside the arena; a tie bumps in the middle; a missed choice is hit; with
      both missed nothing moves.
- [ ] Hearts, "-1" and the board stay readable and change at the hit; the animation ends before the next round opens.
- [ ] No blood or injury, and no more than 3 flashes a second. With reduced motion nothing moves, as today.
- [ ] A test caps the repaints per reveal; the plan names the number (today 10).

## Technical notes
- Files: `src/lib/sprites/arena-painters.ts` (`revealPose`, `arenaFrameKey`), `src/lib/pet-battle/arena-scene.ts`,
  `src/ui/roomlayout/useArenaScene.ts`, the dev demo.
- Why small pets do not touch today: a full lunge is 16 px, the gap between two 32 px boxes. A 16 px pet leaves a wider gap.
  The distance has to follow the width of both pets.
- The style can come from the match id and the round number, so it needs no API change.
- Hands are drawn behind the pets (SIM-273). A jump may reach the hearts above the arena; check it for large pets.
- The PR needs a GIF of every style, with small and large pets.

## Test plan
- Unit: contact for every pair of pet sizes, same style for the same round, no repeat in a row, bounds, reduced motion,
  repaint cap.
- Browser: all styles and pairs, 390 px, zoom 0.4 to 3, arena in the top row, late reads.

## Notes / answers from Ming
- 2026-12-23 — Ming: "với lại thay đổi animation lúc 2 con pet đấu nhau cho đa dạng hơn và đụng chạm nhau".
- 2026-12-23 — Answers: "Ngẫu nhiên mỗi hiệp"; "Chạm và văng ra" (D249).
- 2026-12-23 — Ming: "Duyệt hết, cho merge", before the plan was written. Plan approved with its defaults, merge approved for Medium (2026-12-23, batch 2026-12-23-4).

## Handoff
- 2026-12-23 — claude — DONE: attempt 1 PASS, one small fix after the review, confirmed. Tokens: ux-architect 82k, frontend-developer 132k, planner 173k, implementer 222k, reviewer 161k at attempt 1. Follow-up is in the PR.
