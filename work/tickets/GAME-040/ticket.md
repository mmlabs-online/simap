# GAME-040: Pets at rest on the room maps: beside the chair, sleep and zzz

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux, architecture |
| Gate | none |
| Depends on | GAME-039 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/500 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
A present member's pet rests beside their chair on the check-in map and on room maps, and falls asleep with a zzz when the owner stays seated.

## Scope reference
Spec VIS-08 *On the maps*; VIS-05 performance bar; D78; OQ-253 (rest tile), OQ-254 (sleep delay).

## Scope
- Pure `src/lib/sprites/pet.ts`: deterministic rest-tile rule (left, right, behind the chair; else overlap), stand rest, desk-only spot, member-id order so every browser draws the same.
- Depth-sorted `petPainter` in `depth.ts`, idle seated pets in `idle.ts`, static room maps in `placement.ts` (goldens unchanged without pets).
- Sleep timer (client-local, counted from page load) and code-drawn zzz on the ambient 125 ms tick; reduced motion: static `sit` frame.

## Out of scope
- Following the owner while walking (GAME-041); hearts (GAME-042).

## Acceptance criteria
- [ ] Rest-tile rule is deterministic and unit-tested for free, blocked and shared tiles.
- [ ] Pets draw behind or in front of furniture correctly (depth tests); not focusable, not announced, not clickable.
- [ ] Sleep and zzz after the default delay; reduced motion shows a static pet; the layout editor shows no pets.
- [ ] A busy room stays within the VIS-05 bar; nothing about pets is stored or sent to the server (D78).

## Technical notes
- Pets do not count toward MAX_WALKERS.

## Test plan
- Unit: rest rule, sleep timer, painters.
- Manual: room with several pets, light and dark, reduced motion.

## Notes / answers from Ming
- 2026-12-17 Ming: "Giữ luật cũ" — keep OQ-253 as written (a rest tile is any walkable free tile, even if desk art covers it). Review attempt 1 blocker accepted as known behaviour; follow-up: revise OQ-253 for desk-covered tiles and hide the zzz of a fully hidden pet.
- Plan approved (2026-12-17, batch 2026-12-16-7). Ming: "duyệt hết, theo mặc định"; Decisions 1–6 take their defaults.
- 2026-12-16 Ming: "tạo tất cả ticket ngay bây giờ" (pets, D208).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea VIS-08 pets (D208).
- 2026-12-16 — claude — PLANNING; consult (ux-architect, frontend-developer) and plan READY in batch 2026-12-16-7 (predicted tier medium).
- 2026-12-17 — claude — IN_PROGRESS; plan approved in the batch round (defaults). Implementing on `claude/keen-ride-a9979z`, rebased on main (SIM-223 merged).
- 2026-12-17 — claude — REVIEW attempt 1: REWORK (🔴 pets at south-facing desk seats hidden by desk art; floating zzz). Checks green; AC4 measured (no regression). Waiting on Ming: read OQ-253 "not a desk" as "not covered by desk art"?
- 2026-12-17 — claude — Ming kept OQ-253 as written; no code change. Re-review requested on that basis.
- 2026-12-17 — claude — REVIEW attempt 2: PASS (checks green; accepted behaviour per Ming). DONE; PR opened. Tier medium. Agent calls: consult 2, planner 1, implementer 1, reviewer 2. Follow-ups: revise OQ-253 for desk-covered tiles; hide zzz of a fully hidden pet; `list.pets ?? []` new array per render (RoomMap.tsx:638, BusyRoomDemo.tsx); sleeping pet with missing frames repaints every 500 ms.
- 2026-12-17 — claude — MERGED (Ming merged #500, 2026-12-17T01:24:37Z).
