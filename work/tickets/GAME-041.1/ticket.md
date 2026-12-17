# GAME-041.1: Pets at rest away from the seat

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, architecture |
| Gate | none |
| Depends on | GAME-041 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/506 |

Track: GAME (VIS), branches from and PRs into `main` (D144). Split from GAME-041 at planning (Ming, 2026-12-17, batch 2026-12-17-2: "Duyệt theo mặc định", question 1).

## Goal
On the check-in map a pet whose owner is away from their seat rests in a deterministic place: behind a standing owner, or beside a sofa or public chair, and sleeps there like a seat pet.

## Scope reference
Spec VIS-08 *Resting*; OQ-253, OQ-254; GAME-041 plan (Decisions 7 and follow-ups); `work/tickets/GAME-041/consult-software-architect.md` R-f, R-g, R-h.

## Scope
- Phase-2 rest allocator: seat rest tiles reserved first (GAME-040 rule unchanged), then off-seat rests of own and remote motions in member-id order (optional `reserved` set on `restTiles`).
- Standing owner: behind, then the side tiles, then overlap the owner's tile (8 px).
- Sofa and public chair spots: literal OQ-253 (left, right, behind, else overlap), as Ming kept it for GAME-040.
- Off-seat sleep after 60 s and zzz, with their own timer keys (moving between a sofa and a seat restarts the timer); standing pets never sleep.
- Reduced motion: static `sit` frame at those rests, no sleep or zzz.
- GAME-040 nit: memoise the `pets` input (`list.pets ?? []` in `RoomMap.tsx` and `BusyRoomDemo.tsx`).

## Out of scope
- Revising OQ-253 for tiles covered by furniture art (separate follow-up from GAME-040).
- Server-shared pet positions (§10).

## Acceptance criteria
- [ ] Off-seat rest tiles are deterministic and never shift a seat pet; two pets never claim the same tile (unit tests).
- [ ] A pet beside a sofa or public chair sleeps after 60 s and wakes when the owner stands; a standing owner's pet never sleeps (tests).
- [ ] Reduced motion: static sit pet, no zzz; performance within the VIS-05 bar.

## Test plan
- Unit: allocator order, reserved seat tiles, sofa middle/end spots, sleep keys.
- Manual: sit on a sofa with a pet, wait 60 s; stand in the room.

## Notes / answers from Ming
- Plan approved (2026-12-17, batch 2026-12-17-3). Ming: "Duyệt theo mặc định"; Decisions 1–7 take their defaults.

## Handoff
- 2026-12-17 — claude — BACKLOG; split from GAME-041 at planning (batch 2026-12-17-2).
- 2026-12-17 — claude — PLANNING in batch 2026-12-17-3; consults reused from GAME-041 (frontend-developer, software-architect: R-f/R-g/R-h) plus planner.
- 2026-12-17 — claude — plan READY (medium); approved in batch round. IN_PROGRESS.
- 2026-12-17 — claude — REVIEW attempt 1: PASS. DONE; PR opened. Tier medium. Agent calls: planner 1, implementer 1, reviewer 1 (consults reused from GAME-041). Needs Ming at merge: accept 33.3 ms p50 at 2x as the headless software-render baseline, or check 2x in a GPU browser. Follow-ups: WalkLayer loop restart on `walks` change; remote standing facing not synced (two browsers can disagree on a standing pet's tile); demo setTimeout not cleared; `sleepers` memo closure; OQ-253 art follow-up; hide zzz of hidden pet.
- 2026-12-17 — claude — MERGED: Ming merged PR #506 into main.
