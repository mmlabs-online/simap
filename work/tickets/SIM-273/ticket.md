# SIM-273: Animate the two pets fighting and show hearts above them (GAM-11)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-266 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/592 |

## Goal
A battle on the map looks like a fight: the pets move when they attack and are hit, and everyone sees their hearts.

## Scope reference
`docs/spec-v1.md` §6 GAM-11 *On the arena*, *Reduced motion and accessibility*, *Performance*; VIS-05. D236, OQ-354, D245.

## Scope
- When a round resolves, an attacking pet lunges, a pet that loses hearts recoils, and the lost hearts float up ("-1").
- Three small hearts above each pet on the arena, which change when the hit lands.
- The board above the arena loses its hearts and gets smaller: names, moves, round and result.
- The spec text for GAM-11.

## Out of scope
- New pet frames, idle bouncing while the fighters choose, sounds.
- The fighters' own sheet (SIM-265.1), rules and times.

## Acceptance criteria
- [ ] Each of the nine move pairs, and a missed choice, has a readable animation: who attacks, who is hit, and how much
      is lost. It ends before the next round opens.
- [ ] Hearts show above both pets during the whole match, for small, 32 × 48, flying and uploaded pets, and change when
      the hit lands. At zoom 0.4 to 3 they stay readable or the board shows the number.
- [ ] The board has no hearts and is smaller than today; it never hides a pet at the positions tested in SIM-266.
- [ ] No move, damage or heart change shows before its round resolves. A viewer who arrives late sees the end state.
- [ ] With reduced motion nothing lunges, shakes or floats: hearts and moves just change. Nothing flashes more than 3
      times a second.
- [ ] Screen readers get names, hearts and results as today. The match adds no measurable time per frame over SIM-266.

## Technical notes
- Files: `src/lib/sprites/arena-painters.ts`, `src/lib/sprites/arena-board.ts`, `src/lib/pet-battle/arena-scene.ts`,
  `src/ui/roomlayout/{ArenaBoard,WalkLayer,RoomMap}.tsx`.
- SIM-266 left the lunge out to save motion; D245 brings it in.
- M-266: name tags are drawn over the board and can hide the result line. The plan proposes the drawing order as a
  question for Ming, since this ticket redraws the board.
- The PR needs a GIF and screenshots.

## Test plan
- Unit: positions per animation step, hearts per phase, reduced motion, board size and place.
- Browser: all move pairs, late and lost reads, frame time against `main`.

## Notes / answers from Ming
- 2026-12-23 — Ming: "lời thách đấu sẽ hiện ngay cả khi không đứng gần, và animate lúc 2 con pet đấu nhau trên sàn kèm lượng máu".
- 2026-12-23 — Answers: "Lao vào và giật lùi"; "Trên đầu pet, bỏ ở bảng" (D245).
- 2026-12-23 — Plan approved (2026-12-23, batch 2026-12-23-3). Merge approved (2026-12-23, batch 2026-12-23-3). Ming: "Duyệt hết, cho merge"; plan questions by their defaults (D248).
- 2026-12-23 — Ming: "bỏ SIM-273 khỏi batch". The merge approval of that batch no longer applies.
- 2026-12-23 — Ming: "thêm lại vào batch". Back in batch 2026-12-23-3 as before: plan approved, merge approved (Ming's "Duyệt hết, cho merge" of the same day).
- 2026-12-23 — Ming: "bỏ" (skip the browser performance measurement, to finish sooner). The part "adds no measurable time per frame" is accepted without a measurement; the repaint cap in the unit tests stays. The feel on a real phone is checked with M-266.

## Handoff
- 2026-12-23 — claude — BACKLOG: taken out of batch 2026-12-23-3 before any code. plan.md is READY (updated for D246, D247; approved with the defaults in D248) and expects SIM-272 to be merged first. Tokens: ux-architect 76k, frontend-developer 129k, planner 259k and 330k.
- 2026-12-23 — claude — DONE: attempt 2 PASS (attempt 1: the arena button covered the hearts in the top rows). Built before SIM-272 merged, so SIM-272 must re-run the 390 px layout check on top of this. Tokens: implementer 282k, reviewer 162k at attempt 1 (attempt 2 not known when this was written).
