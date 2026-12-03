# GAME-008: New character head off the map

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | GAME-007 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-03T15:50:09Z |
| PR | — |

Track: GAME (D136). Branch `ticket/GAME-008` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Show the new head and hair wherever the old pixel head already appears outside the map.

## Scope reference
Spec VIS-03 last bullet (D133), PRE-02, PRE-06, PRE-08, POR-06.

## Scope
- Chat avatar fallback, Online cards, welcome card, POR-06 preview use the new head renderer.

## Out of scope
- Management screens (D52, D133).

## Acceptance criteria
- [ ] The four places render the new head and hair for a member's look.
- [ ] No management screen changes.
- [ ] Reduced motion: static.

## Technical notes
- Files: `src/ui/checkin/PixelHead.tsx`, `ChatAvatar.tsx`, `WhosHere.tsx`, `CheckinWelcome.tsx`, `src/ui/portal/LookPreview.tsx`.
- Risks / open questions: —

## Test plan
- Unit: component tests for each place.
- Manual: check-in view and My Portal.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).
