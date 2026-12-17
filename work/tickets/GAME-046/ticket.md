# GAME-046: Make the Butterfly pet fly in circles above its owner's head

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | GAME-044, GAME-045 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/520 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
The Butterfly pet flies in slow circles above its owner's head instead of sitting, sleeping and following on the floor, so it reads as a butterfly on the maps.

## Scope reference
Spec VIS-08 *Following on the check-in map*, *Resting*, *Drawing*, *Reduced motion* and *Room maps*; D218 (Butterfly pet,
"the butterfly flutters"); GAME-040 / GAME-041 / GAME-041.1 (rest and follow placement), GAME-042 (pet click targets),
GAME-044 (butterfly art: "flutters low above the floor").
New request from Ming (2026-12-17): "tại sao con bướm lại bò dưới đất, phải bay vòng vòng trên đầu chứ". This amends
VIS-08 and D218 for the butterfly only: the plan records a new decision row and the VIS-08 wording.

## Scope
- A butterfly-only "fly" mode in the pet renderer (`src/lib/sprites/pet.ts`, `src/ui/roomlayout/` WalkLayer / paint):
  the butterfly hovers above its owner's head and circles over time, with its wings flapping continuously (the
  existing `walk` frames).
- The fly mode applies wherever pets are drawn today (check-in map: owner seated, standing still, walking; room maps
  with presence): the butterfly stays above its owner instead of the rest tile (OQ-253) or the one-tile-behind follow
  position.
- Its `pet.shadow` stays on the floor under the butterfly's circle position.
- The butterfly never sleeps and shows no "zzz" (OQ-254 does not apply to it).
- Which pets fly is data, not a hard-coded check scattered in the renderer (e.g. one flying-pet key set in `src/lib`).
- Spec VIS-08 and `docs/art/style-guide.md` (butterfly line) updated to the new behaviour.

## Out of scope
- New art or redrawn butterfly frames (the GAME-044 frames are reused; any art change is a follow-up with Ming's D138 review).
- Flying for any other pet (snake, snowman, starter pets, Admin-uploaded pets).
- Position sync or anything stored on the server (still display-only, D78).

## Acceptance criteria
- [ ] On the check-in map and on room maps with presence, an equipped butterfly is drawn above its owner's head
      (seated, standing and walking) and moves in a circle over time; other pets behave exactly as before.
- [ ] The butterfly's wings flap continuously (walk frames cycle) while flying; its shadow is drawn on the floor below it.
- [ ] The butterfly never plays `sleep` and never shows "zzz", however long its owner stays seated.
- [ ] Drawing stays within VIS-08 *Drawing*: the butterfly ticks with the ambient clock (8 fps or less), stops while the
      tab is hidden, and name tags, bubbles and seat overlays stay above it; GAME-042 hearts still work on a click on
      the butterfly at its drawn position.
- [ ] Reduced motion: the butterfly is shown still above its owner's head (one frame, no circling, no flapping).
- [ ] Unit tests cover the circle position over time, the never-sleeps rule, the shadow position, reduced motion and
      that non-flying pets' ops are unchanged.

## Technical notes
- Files: `src/lib/sprites/pet.ts` (+ tests), `src/lib/sprites/pet-hit.ts` (click targets follow the drawn position),
  `src/ui/roomlayout/WalkLayer.tsx`, `src/ui/roomlayout/paint.ts`, `docs/spec-v1.md` (VIS-08), `docs/art/style-guide.md`,
  `work/decisions.md`.
- Open questions for PLAN (PM defaults, Ming may change): hover height (default about one tile above the head), circle
  radius (default about half a tile) and period (default about 4 s); depth order of the flying butterfly (default: drawn
  above its owner and the furniture of the owner's row, below name tags); whether the per-owner circle phase is
  deterministic from the owner seed so every viewer sees the same circle (default yes).
- Risk: the rest tile (OQ-253) and follow position are shared code; keep the change behind the flying-pet check so the
  other 6 pets' frames and positions are unchanged.
- No DB, API or High path.

## Test plan
- Unit: circle maths over time, never sleeps, shadow on the floor, reduced motion, other pets unchanged, hit target at
  the drawn position.
- Manual (Ming): equip the butterfly, check in, sit for over 60 s, stand, walk; look on the check-in map and a room map.

## Notes / answers from Ming
- 2026-12-17 Ming: "tại sao con bướm lại bò dưới đất, phải bay vòng vòng trên đầu chứ"; "Tạo ticket bướm bay".

## Handoff
- 2026-12-17 — claude — BACKLOG; created from Ming's request.
### 2026-12-17 — claude — DONE
- Agent calls: 5 (frontend-developer×1 59k, ux-architect×1 35k, planner×1 147k, implementer×1 109k, reviewer×1 70k; default models).
- Done: consult, plan READY (D221 decisions 1–11), implement attempt 1, review PASS (all checks green, 10487 tests); PR https://github.com/mmlabs-online/simap/pull/520.
- In progress / next: Ming reviews and merges; manual visual check after merge (see PR).
- Gotchas: tiles are 32 px and name tags sit right above the head, so the butterfly circles in the strip between hair and tag line, not "one tile above" (changed from the ticket). Ran on the session branch claude/practical-archimedes-h49oet, not ticket/GAME-046; board row updated on this branch (lands on main with the merge).
### 2026-12-17 — claude — MERGED
- PR #520 merged by Ming (2026-12-17 10:17 UTC). The screenshots and the CLAUDE.md "UI PRs carry screenshots" rule were committed after the merge, so they land in a follow-up PR.
