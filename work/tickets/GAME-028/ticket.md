# GAME-028: Own character movement controller

| Field | Value |
|---|---|
| State | DONE |
| Priority | P1 |
| Size | M |
| Areas | ui, architecture |
| Gate | none |
| Depends on | GAME-025, GAME-027 |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-07 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/PRNUM |

Track: GAME (runs on `main`, D144). Branch `ticket/GAME-028` from `origin/main`; PR into `main`.

## Goal
The member's character actually walks, re-routes, sits and stands in response to move intents, and resets to the seat when it should.

## Scope reference
Spec PRE-09 *Who can move, where*, *Drawing* (reduced motion), *Shared positions* (reset rules); PRE-07 (walk-out from the current position). Decision D152.

## Scope
- Pure lib state machine: position, path following at PRE-07 speed, re-route from the current tile mid-walk, sit at a sit spot or own seat (facing), stand up on the next move.
- Reduced motion: jump to destination.
- Reset to the seat spot on page load / room open, check-in, move seat and check-out; check-out walk-out starts from the current position.
- Own seat sit is visual only (no presence write).

## Out of scope
- Depth-sorted drawing (GAME-029) — until then the walker draws on the existing overlay.
- Server sync (GAME-030+).

## Acceptance criteria
- [ ] A move intent mid-walk re-routes from the tile being entered, with no jump.
- [ ] Arriving at a sit spot or the own seat spot sits with that spot's facing; the next intent stands and walks.
- [ ] With reduced motion the character appears at the destination with no walk frames.
- [ ] Reload, check-in or move seat puts the character at its seat; check-out walks out from where it stands.
- [ ] No presence API call is made by sitting at the own seat.

## Technical notes
- Files: `src/lib/sprites/walk.ts` (or a new `move.ts`), `src/ui/roomlayout/useWalks.ts` / new hook, tests.
- Risks: interplay with presence-driven PRE-07 walks of the same member.

## Test plan
- Unit: controller transitions with a fake clock.
- Manual: walk, re-route, sit, reload.

## Notes / answers from Ming
- Plan approved (2026-12-07, batch 2026-12-07-2). Ming: "duyệt hết; cho merge GAME-025, 027, 028; câu hỏi theo mặc định" (batch questions 1–14 at their defaults).
- Merge approved (2026-12-07, batch 2026-12-07-2).
—

## Handoff

### 2026-12-07 — claude — DONE
- Agent calls: 7 (PLAN: frontend-developer×1 25k, software-architect×1 55k, planner×1 106k; build: implementer×2 139k + 11k, reviewer×2 90k + ~20k).
- Done: attempt 1 (80b9448a) → REWORK (move seat while away walked from the old seat; live region announced presence walks; repeated text not re-announced under reduced motion); attempt 2 (66692cb6) fixed all three; reviewer PASS; PR https://github.com/mmlabs-online/simap/pull/PRNUM (Medium, merge approved).
- Next: CI, squash-merge; then GAME-026 (High, Ming merges).
- Follow-ups: look captured at motion creation (mid-session look change not picked up); reduced-motion move to the current tile faces south; camera follow sets scroll directly (may fight the zoom ease); brief window after a move response where "Back to my seat" heads for the old seat. Size ~800 product lines accepted by the reviewer (no split).
