# GAME-025: Walk grid: free tiles and sit targets

| Field | Value |
|---|---|
| State | DONE |
| Priority | P1 |
| Size | S |
| Areas | architecture |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-07 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/PRNUM |

Track: GAME (runs on `main`, D144). Branch `ticket/GAME-025` from `origin/main`; PR into `main`.

## Goal
The shared lib can tell, for a room layout, which tiles a checked-in member may walk to and which spots they may sit on, and find a path to them, so the client and the server use one rule.

## Scope reference
Spec PRE-09 *Who can move, where*; LAY-01 (walking block rules); LAY-07 *Sittable items*; OQ-123 (D152). Decision D152.

## Scope
- Extend `walkGrid` / `findPath` (`src/lib/sprites/walk-path.ts`): free-tile set (in room, not blocked, not a seat desk, chair or standing spot), sit spots of sittable items from library metadata (tile + facing), the member's own seat spot as an allowed goal, other members' seat spots excluded.
- `findPath` may end on a blocked sit tile as the last step only.
- Sit spot metadata shape per library key (sofa: one spot per seating-row tile, per tile of width when resized; back row blocks). Pure lib, no UI.

## Out of scope
- The `chair.public` item itself and its art (GAME-026).
- Input, controller, rendering (GAME-027 to GAME-029).

## Acceptance criteria
- [ ] A destination check returns allowed / not allowed for: free tile, blocked tile, out of bounds, own seat spot, another member's seat spot, free sit spot.
- [ ] A path to a sit spot ends on the spot with the spot's facing; no path ever crosses a blocking tile.
- [ ] A sofa of width N exposes N sit spots on its seating row; its back row stays blocked.
- [ ] Existing PRE-07 walk-in/out paths are unchanged (current walk-path tests pass).

## Technical notes
- Files: `src/lib/sprites/walk-path.ts`, `registry.ts` / `keys.json` (sit metadata), tests.
- Risks: sofa resize (fixedSize false) changes spot count; key spots by tile, not fixture id (fixture ids change on every layout save).

## Test plan
- Unit: walk-path tests for each AC case, including a resized sofa.
- Manual: none.

## Notes / answers from Ming
- Plan approved (2026-12-07, batch 2026-12-07-2). Ming: "duyệt hết; cho merge GAME-025, 027, 028; câu hỏi theo mặc định" (batch questions 1–14 at their defaults).
- Merge approved (2026-12-07, batch 2026-12-07-2).
—

## Handoff

### 2026-12-07 — claude — DONE
- Agent calls: 3 (planner×1 sonnet 39k, fast lane; implementer×1 35k; reviewer×1, resumed once after an API 529, ~40k).
- Done: plan approved in batch 2026-12-07-2 (questions 1–3 default); implemented attempt 1 (ac365fa6); reviewer PASS; PR https://github.com/mmlabs-online/simap/pull/PRNUM (Medium, merge approved).
- Next: CI, squash-merge; then GAME-027.
- Nits for later tickets: `sit-spots.test.ts:22` mutates `SIT_RULES` to test rotation (use GAME-026's real `chair.public` entry); `walkTarget` scans all seat spots per call (fine unless called on pointer move).
