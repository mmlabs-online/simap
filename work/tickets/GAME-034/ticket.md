# GAME-034: Away-from-seat look: empty chair with monitor on; tag and bubble follow the character

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | GAME-029, GAME-032 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-07 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/344 |

Track: GAME (runs on `main`, D144). Split from GAME-029 (AC2) in batch 2026-12-07-3, question 1 (Ming: default yes).

## Goal
While a present member's character is away from their seat, the seat looks occupied-but-empty (chair empty, monitor on) and the name tag and chat bubble follow the character.

## Scope reference
Spec PRE-06 as amended (away-from-seat look, `:1383-1385`); PRE-09 *Drawing* (`:1568`); OQ-121; D152.

## Scope
- A `vacant` drawn presence (no character, chair drawn, monitor screen and pulse on) for a present member whose character is off-seat — own and other members — instead of `away`.
- `SeatOverlay` hides that seat's tag and bubble.
- A follow tag and bubble positioned by a ref and `transform` from the per-frame callback (no React state per frame), keyboard-reachable as the open tag is today.

## Out of scope
- Multi-tab re-sync (GAME-035).

## Acceptance criteria
- [ ] While a present member is away from their seat, the seat draws an empty chair with the monitor on and no tag; the tag and bubble draw above the character and follow it.
- [ ] Seats hidden by other members' walk-in (PRE-07) still draw as `away`.
- [ ] The follow tag stays keyboard-reachable and does not re-render React per frame.

## Technical notes
- Files: `src/lib/sprites/placement.ts` (`:702`, `:804`), `src/lib/sprites/walk.ts` (`drawPresence`), `src/ui/roomlayout/RoomMap.tsx`, `SeatOverlay.tsx`, `WalkLayer.tsx`.
- Open questions carried from the GAME-029 consult: does the seat look vacant while the character walks to or from it, or only once off-seat? Is the following tag interactive or display-only?

## Test plan
- Unit: drawn-presence state for own and remote off-seat members; overlay hides the seat tag.
- Manual: walk away from the seat and back at 1× and 2×; another member walking.

## Notes / answers from Ming
- Plan approved (2026-12-08, batch 2026-12-08-1).
- Merge approved (2026-12-08, batch 2026-12-08-1).
- 2026-12-08: batch questions 1–4 answered at their defaults (see work/batches/2026-12-08-1.md).

## Handoff

### 2026-12-08 — claude — DONE
- Agent calls: 5 (frontend-developer×1 opus 42k, ux-architect×1 opus 31k, planner×1 opus 102k, implementer×1 opus 91k, reviewer×1 opus 61k; totals as reported by the Agent tool, in+out combined) — 5 calls, ~327k tokens.
- Done: vacant seat look, follow tag and bubble, seat label; review PASS attempt 1; PR #344 (session branch → main).
- In progress / next: auto-merge after green CI (Medium, merge approved); then GAME-035 builds on this.
- Gotchas: tests run without a DOM; visual checks are Ming's after merge.

