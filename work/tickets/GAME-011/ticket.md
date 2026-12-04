# GAME-011: sit↔stand transition

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | GAME-006 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-04T00:16:49Z |
| PR | — |

Track: GAME (D136). Branch `ticket/GAME-011` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Play a short transition between walking and sitting in both directions.

## Scope reference
Spec VIS-02 P2 (D129).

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
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).
2026-12-04 — Claude Code — IN_PROGRESS; implement attempt 1 (transition frames, walk timeline, tests); preview written for Ming.
