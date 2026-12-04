# GAME-012: Camera easing

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-04T00:40:46Z |
| PR | — |

Track: GAME (D136). Branch `ticket/GAME-012` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Zoom and button/key/wheel panning ease smoothly.

## Scope reference
Spec VIS-05 camera bullet (D88, D91).

## Scope
- Easing between D88 zoom steps and for button, key and wheel panning; drag follows the pointer as today.

## Out of scope
- Fly to a colleague (SIM-091).

## Acceptance criteria
- [ ] Zoom steps and range unchanged.
- [ ] Easing is whole-pixel at rest.
- [ ] Reduced motion: instant.

## Technical notes
- Files: `src/lib/sprites/zoom.ts`, `pan.ts`, map view component.
- Risks / open questions: —

## Test plan
- Unit: easing curve and end state.
- Manual: zoom and pan on the check-in map.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).
