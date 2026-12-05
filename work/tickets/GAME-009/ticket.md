# GAME-009: Furniture states and ambient animation

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | architecture, ui |
| Gate | none |
| Depends on | GAME-004 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/275 |

Track: GAME (D142). Branch `ticket/GAME-009` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Make the office feel alive: glowing monitors for checked-in members, swaying plants, steaming mugs and soft shadows.

## Scope reference
Spec VIS-05 (D78 kept).

## Scope
- Manifest entries may declare on/off states and frames (list, ms per frame).
- Monitor glow while the seat's member is checked in; plants, steam, contact shadows.
- Ambient ticks at ≤ 8 fps; repaint only on frame change; stop while the tab is hidden.
- Editor canvas stays static.

## Out of scope
- Time-of-day tint (GAME-010).

## Acceptance criteria
- [ ] Keys without states draw as today.
- [ ] A checked-in member's monitor glows; it stops on check-out.
- [ ] Ambient animation never exceeds 8 fps and stops when hidden.
- [ ] Reduced motion: static frames.
- [ ] The layout editor shows no animation.

## Technical notes
- Files: `src/lib/sprites/` (manifest types, ambient frame picker), `src/ui/roomlayout/WalkLayer.tsx`/`paint.ts`, `sprite-map.json`, validator.
- Risks / open questions: CPU on busy rooms; measure with 8 walkers.

## Test plan
- Unit: frame picker timing, state selection, manifest validation.
- Manual: busy room, background tab.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D134–D143).

### 2026-12-03 — claude — DONE
- Agent calls: 5 (frontend-developer×1, software-architect×1 ~99k, planner×1 ~174k, implementer×1 ~140k, reviewer×1 ~76k)
- Done: states/anim manifest model + variant filter, global 125 ms ambient picker, overlay wiring, original steam art, monitor pulse; PASS on attempt 1; PR #275 into feature/change-game-ui.
- In progress / next: Ming confirms A1–A6 and the post-merge checks; GAME-009.1 (plant sway, monitor-on art).
- Gotchas: pack only with --keep-atlas; variant keys must stay out of placeable lists (isPlaceableKey); fixture atlas-before-game-009.json.
