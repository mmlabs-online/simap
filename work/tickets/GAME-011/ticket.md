# GAME-011: sit↔stand transition

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | GAME-006 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/279 |

Track: GAME (D142). Branch `ticket/GAME-011` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Play a short transition between walking and sitting in both directions.

## Scope reference
Spec VIS-02 P2 (D135).

## Scope
- Draw one transition frame per direction; play it between walk and seat both ways.

## Out of scope
- `wave` (SIM-090).

## Acceptance criteria
- [ ] Walk-in ends stand → transition → sit; walk-out starts sit → transition → stand.
- [ ] Reduced motion skips it.
- [ ] Ming approved the frames.

## Technical notes
- Files: `walk.ts`, `sprite-map.json`, art export.
- Risks / open questions: —

## Test plan
- Unit: walk timeline includes the transition.
- Manual: check-in and check-out.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D134–D143).
2026-12-04 — Claude Code — IN_PROGRESS; implement attempt 1 (transition frames, walk timeline, tests); preview written for Ming.

### 2026-12-04 — claude — DONE
- Agent calls: 3 (planner×1 sonnet ~74k, implementer×1 ~110k, reviewer×1 ~68k); fast lane, no consult.
- Done: trans frames (8 keys) derived from MetroCity stand, walk timeline lead/tail 150 ms, hasTransition gate; PASS on attempt 1; PR #279 into feature/change-game-ui.
- In progress / next: Ming approves the frames (AC3) and A1–A3; optional knee paint grid.
- Gotchas: pack only with --keep-atlas; fixture atlas-before-game-011.json; sit sheets are now 96x128 (3 columns).
