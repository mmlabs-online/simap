# GAME-040: Pets at rest on the room maps: beside the chair, sleep and zzz

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P2 |
| Size | M |
| Areas | ui, ux, architecture |
| Gate | none |
| Depends on | GAME-039 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-16 |
| Claimed by | claude@2026-12-16T17:20:27Z |
| PR | — |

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
- 2026-12-16 Ming: "tạo tất cả ticket ngay bây giờ" (pets, D208).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea VIS-08 pets (D208).
