# GAME-010: UTC+7 time-of-day light tint

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | GAME-009 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-03T17:15:32Z |
| PR | — |

Track: GAME (D136). Branch `ticket/GAME-010` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Soft morning, day, evening and night light over the room, from the browser clock.

## Scope reference
Spec VIS-05 (D35).

## Scope
- Pure tint function of UTC+7 time; drawn under tags, bubbles and seat-state overlays.

## Out of scope
- Editor canvas (no tint).

## Acceptance criteria
- [ ] Tint changes with UTC+7 time, not the browser's zone.
- [ ] Name tags, bubbles and overlays keep their contrast.
- [ ] The tint stays with reduced motion.

## Technical notes
- Files: `src/lib/sprites/` (tint), `src/ui/roomlayout/`.
- Risks / open questions: —

## Test plan
- Unit: tint by hour, UTC+7 conversion.
- Manual: check at different clock times.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).
