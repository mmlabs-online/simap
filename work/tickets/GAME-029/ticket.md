# GAME-029: Depth-sorted character drawing with furniture

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | ui, architecture |
| Gate | none |
| Depends on | GAME-028 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-07 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/337 |

Track: GAME (runs on `main`, D144). Branch `ticket/GAME-029` from `origin/main`; PR into `main`.

## Goal
Characters anywhere in the room look right: hidden behind desks, sofas and wall tops when behind them, in front when in front, and a seat looks right while its member is away from it.

## Scope reference
Spec PRE-09 *Drawing*; PRE-06 as amended (away-from-seat look); OQ-121 (D152); VIS-05 performance bar. Decision D152.

## Scope
- Sort all characters (idle, walking, standing, seated off-seat) by tile row; mask furniture in front of each character (extend the `eraseMask` approach in `paint.ts`) so the static canvas shows through.
- Away-from-seat look: empty chair, monitor on, no tag at the seat; the name tag and chat bubble follow the character.
- Performance: dirty-rect repaint, idle tick when nothing moves; review `MAX_WALKERS` for free movement (walkers past the cap snap).

## Out of scope
- Other members' sync (GAME-032).

## Acceptance criteria
- [ ] A character standing behind a desk or sofa is partly hidden by it; in front, it covers it (snapshot/paint tests).
- [ ] While a present member is away from their seat, the seat draws an empty chair with the monitor on and no tag; the tag and bubble draw above the character.
- [ ] Tags, bubbles, seat overlays and the time tint stay above characters.
- [ ] 8 walkers plus ambient animation on a large room keep the VIS-05 bar (measured, recorded in impl-log).

## Technical notes
- Files: `src/ui/roomlayout/paint.ts`, `WalkLayer.tsx`, `src/lib/sprites/placement.ts`, `idle.ts`.
- Risks: clipping artefacts around multi-tile furniture and custom-image items; full overlay repaint cost at high zoom. Architect sized this M–L; split to .1/.2 at PLAN if it grows.

## Test plan
- Unit: sort/mask selection tests.
- Manual: walk around desks, sofas, walls at 1× and 2×; frame timing check.

## Notes / answers from Ming
- Plan approved (2026-12-07, batch 2026-12-07-3)
- Merge approved (2026-12-07, batch 2026-12-07-3)
- Batch questions 1–3: defaults (Ming, 2026-12-07: "duyệt hết; cho merge GAME-029…033; câu hỏi theo mặc định")

## Handoff

### 2026-12-07 — claude — DONE
- Agent calls: 5 (PLAN: frontend-developer×1 35k, software-architect×1 43k, planner×1 103k; build: implementer×1 143k, reviewer×1 54k).
- Done: attempt 1 PASS; merged origin/main (SIM-116b, paint.test.ts conflict: kept both); Checks green (6679 tests); PR https://github.com/mmlabs-online/simap/pull/337 (Medium, merge approved).
- Next: CI, then the merge rule. AC2 → GAME-034.
- Gotchas: another session put GAME-029 to PLANNING on main at 13:11 UTC (branch `claude/game-029-179664907032640`, consult only); flagged in the PR.

### 2026-12-07 — claude — MERGED
- #337 green, tier medium, merge approved; squash-merged by the agent (25a845d0). Checks on main green (6679 tests).
- Ming after merge: re-run `/dev/roommap-busy` in desktop Chrome at 1× and 2×; walk around desks, a sofa and a wall in a real room. The other session's GAME-029 branch (`claude/game-029-179664907032640`, BLOCKED on plan approval, M-149 on that branch only) is superseded.
