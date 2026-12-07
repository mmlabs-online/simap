# GAME-029.2: Check-in map performance: dirty-rect repaint and walker cap

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P1 |
| Size | S |
| Areas | ui, architecture |
| Gate | none |
| Depends on | GAME-029 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-07 |
| Claimed by | — |
| PR | — |

Track: GAME (runs on `main`, D144). Split from GAME-029 (plan approved by Ming 2026-12-07, M-149).

## Goal
A busy check-in room stays smooth on phones and desktops.

## Scope reference
Spec PRE-09 *Drawing*; PRE-06 as amended and OQ-121 (D152); VIS-05. Split proposal in `work/tickets/GAME-029/plan.md` (## Split proposal).

## Scope
- Measure first (dev fixture or Vitest bench of the character painters on the largest seeded layout).
- Pure dirty-rect union in lib (tested): clip, `clearRect`, repaint only intersecting painters; full clear fallback.
- `MAX_WALKERS` rule: own counts toward 8; record the decision line.

## Out of scope
- Other members' sync (GAME-032).

## Acceptance criteria
- [ ] 8 walkers plus ambient animation on a large room keep the VIS-05 bar (measured with a sign-in-free method, recorded in impl-log).
- [ ] Only the changed regions of the character layer repaint while characters move; a zoom, size or list change does a full repaint.
- [ ] At most 8 characters animate including the own character; the rest snap to their end state.

## Technical notes
- Files: `WalkLayer.tsx`, `paint.ts`, `walk.ts`, new lib dirty-rect module, tests.
- Defaults approved with the GAME-029 plan (2026-12-07): own character counts toward `MAX_WALKERS` 8; VIS-05 bar = p95 frame ≤ 16.7 ms and character-layer paint ≤ 4 ms with 8 walkers plus ambient at 1× and 2× on the largest seeded room; reduced-motion overlap accepted as a follow-up.
- No Identity credentials in the sandbox: the signed-in visual / timing check is a post-merge Ming step.

## Test plan
- Unit: see GAME-029 plan split proposal.
- Manual: signed-in check-in room at 1× and 2× (Ming, after merge).

## Notes / answers from Ming
—

## Handoff
- 2026-12-07 — claude — BACKLOG; split from GAME-029 (M-149).
