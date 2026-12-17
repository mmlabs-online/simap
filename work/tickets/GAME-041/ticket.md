# GAME-041: Pets follow their owner on the check-in map

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, architecture |
| Gate | none |
| Depends on | GAME-040 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/505 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
On the check-in map a pet walks one tile behind its owner along the owner's path, for the own character and everyone else's.

## Scope reference
Spec VIS-08 *On the maps*; PRE-07 walk-in/out; PRE-09 free movement; D78.

## Scope
- Optional client-only `petFrom` tile on `ActiveWalk`; shared progress helper out of `walkFrame`; pet at the owner's progress index on `[petFrom, ...path]`.
- `petTileAt(motion, now)` for re-routes and chained arrow steps (no jumps); walk-in enters behind the owner, walk-out starts beside the chair.
- Own, remote and presence walks; pet walk frames on the WalkLayer timer key; reduced motion: no follow animation.

## Out of scope
- Server-shared pet positions (§10); several pets out at once.

## Acceptance criteria
- [ ] The pet stays exactly one tile behind at the owner's speed and ends on its rest tile (unit tests).
- [ ] Re-routing mid-walk and repeated arrow steps never make the pet jump (tests).
- [ ] Other members' pets follow their synced characters with no new server data.
- [ ] Reduced motion: no follow animation; performance within the VIS-05 bar.

## Technical notes
- Size M–L; split at planning if needed.

## Test plan
- Unit: follow maths, petTileAt, lead/tail.
- Manual: walk around, sit on a sofa, walk out.

## Notes / answers from Ming
- Plan approved (2026-12-17, batch 2026-12-17-2). Ming: "Duyệt theo mặc định"; Decisions 1–10 take their defaults. Split: off-seat rests moved to GAME-041.1.
- 2026-12-16 Ming: "tạo tất cả ticket ngay bây giờ" (pets, D208).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea VIS-08 pets (D208).
- 2026-12-17 — claude — PLANNING in batch 2026-12-17-2; consult (frontend-developer, software-architect).
- 2026-12-17 — claude — plan READY (medium); approved in batch round (defaults). IN_PROGRESS.
- 2026-12-17 — claude — REVIEW attempt 1: REWORK (🔴 held arrow key out of a seat/sit spot stalls the owner 357 ms behind the pet bridge; 🟡 petRests via useState+effect goes stale when seat move and presence land in one commit). Checks green; AC4 spot-checked. Rework 1 dispatched.
- 2026-12-17 — claude — REVIEW attempt 2: PASS (chain timing identical with/without pet; same-commit petRests test). DONE; PR opened. Tier medium. Agent calls: consult 2, planner 1, implementer 2, reviewer 2. Follow-ups: GAME-041.1 (off-seat rests, sleep, `list.pets` nit; keep chain-timing tests); ref assigned during render (RoomMap.tsx:485); continuity test allows half a tile across the whole sequence; busy demo walks have no `petTo`.
- 2026-12-17 — claude — MERGED (Ming merged #505, 2026-12-17T03:12:49Z).
