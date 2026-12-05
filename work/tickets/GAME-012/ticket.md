# GAME-012: Camera easing

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/281 |

Track: GAME (D142). Branch `ticket/GAME-012` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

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
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D134–D143).

### 2026-12-04 — claude — DONE
- Agent calls: 3 (planner×1 sonnet ~48k, implementer×1 ~57k, reviewer×1 ~56k); fast lane, no consult.
- Done: pure ease math + createCameraEase/useCameraEase (CSS-transform zoom ease, integer pan tween, drag snap, reduced-motion off); PASS on attempt 1 with two should-fix follow-ups; PR #281 into feature/change-game-ui.
- In progress / next: follow-ups (zoom during pan ease drift; shouldEaseZoom tests); Ming feel-check on trackpad/wheel.
- Gotchas: no DOM test env — hook logic tested through the factory; notch heuristic |delta| ≥ 50.
