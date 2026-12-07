# GAME-029.1: Away-from-seat look and moving name tag and bubble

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
A member who walks away from their seat leaves an empty chair with the monitor on, and their name tag and bubble move with them.

## Scope reference
Spec PRE-09 *Drawing*; PRE-06 as amended and OQ-121 (D152); VIS-05. Split proposal in `work/tickets/GAME-029/plan.md` (## Split proposal).

## Scope
- Draw-only `"elsewhere"` presence in lib/sprites (domain `SeatPresence` unchanged); `drawPresence` maps the own hidden seat to it; presence walks stay `"away"`.
- `buildDrawList` draws an elsewhere seat with an empty chair, the `screen` op and its pulse.
- `SeatOverlay` skips the static tag and bubble at elsewhere seats; a `CharacterTags` layer draws one tag-plus-bubble anchor (`{ seatId, x, y }`) per off-seat character, updated imperatively from `onOwnFrame` (reusable by GAME-032).

## Out of scope
- Other members' sync (GAME-032).

## Acceptance criteria
- [ ] While a present member is away from their seat, the seat draws an empty chair with the monitor on and no tag.
- [ ] The tag and bubble draw above the character and follow it while it walks, without a React render per frame.

## Technical notes
- Files: `walk.ts`, `placement.ts`, `SeatOverlay.tsx`, new `CharacterTags.tsx`, `RoomMap.tsx`, tests.
- Defaults approved with the GAME-029 plan (2026-12-07): own character counts toward `MAX_WALKERS` 8; VIS-05 bar = p95 frame ≤ 16.7 ms and character-layer paint ≤ 4 ms with 8 walkers plus ambient at 1× and 2× on the largest seeded room; reduced-motion overlap accepted as a follow-up.
- No Identity credentials in the sandbox: the signed-in visual / timing check is a post-merge Ming step.

## Test plan
- Unit: see GAME-029 plan split proposal.
- Manual: signed-in check-in room at 1× and 2× (Ming, after merge).

## Notes / answers from Ming
—

## Handoff
- 2026-12-07 — claude — BACKLOG; split from GAME-029 (M-149).
