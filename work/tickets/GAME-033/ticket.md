# GAME-033: Sit spot occupancy: one sitter per spot

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | S |
| Areas | api, ui |
| Gate | none |
| Depends on | GAME-026, GAME-030, GAME-032 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-07 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/341 |

Track: GAME (runs on `main`, D144). Branch `ticket/GAME-033` from `origin/main`; PR into `main`.

## Goal
Two members never sit on the same public chair or sofa spot; the second one is turned away gracefully.

## Scope reference
Spec PRE-09 *Sit spot occupancy*; LAY-07 *Sittable items* (removing an item clears sitters). Decision D152.

## Scope
- Claims in the position store keyed by org + room + layout version + tile (not fixture id); check-and-set with no await in between.
- 409 `spot_taken` when taken; a claim of a member no longer active moves to the caller.
- Release on moving away, position clear, layout save that removes or moves the item.
- Client: on `spot_taken` walk to the nearest free tile next to the spot and show the cue.

## Out of scope
- Own seat (no claim: visual only).

## Acceptance criteria
- [ ] Two near-simultaneous sits on one spot: exactly one succeeds, the other gets 409 `spot_taken`.
- [ ] A spot frees when its sitter moves, checks out, or their position is cleared.
- [ ] Removing or moving the item in the editor clears its sitters (they return to their seats).
- [ ] The refused client ends beside the spot standing, with the cue, and no error toast.

## Technical notes
- Files: position store, position route, client sync hook, tests.
- Risks: stale holds from closed tabs (bounded by the 60 s clear).

## Test plan
- Unit: claim race and release paths.
- Manual: two browsers on one sofa.

## Notes / answers from Ming
- Plan approved (2026-12-07, batch 2026-12-07-3)
- Merge approved (2026-12-07, batch 2026-12-07-3)
- Batch questions 18–22: defaults (Ming, 2026-12-07: "duyệt hết; cho merge GAME-029…033; câu hỏi theo mặc định")

## Handoff

### 2026-12-07 — claude — DONE
- Agent calls: 3 build (+ planner sonnet 73k earlier), tokens ~203k build (implementer opus 92k; reviewer opus 73k; security auditor 38k)
- Done: attempt 1 PASS, security no 🔴; test:db green on a local throwaway Postgres; PR https://github.com/mmlabs-online/simap/pull/341 (Medium, merge approved in batch 2026-12-07-3).
- In progress / next: CI, merge rule; batch closes.
- Gotchas: plan predated GAME-030/032 — adaptations in impl-log; pure decider is `src/lib/realtime/sit-spots.ts` (sprites/sit-spots.ts is geometry).
