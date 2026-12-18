# SIM-248.1: Lobby door walks carry the pet to and from its rest tile

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | SIM-248 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | claude@2026-12-17T23:26Z |
| PR | https://github.com/mmlabs-online/simap/pull/546 |

## Goal
When a lobby member walks in from the door or walks out to it, the pet moves smoothly to and from its rest tile beside the owner's spawn, as it does for seat walks. Today a walk-in ends with the pet up to two tiles off and then jumping to its rest tile. A walk-out starts with the pet snapping onto the owner's tile instead of leaving from where it sat.

## Scope reference
docs/spec-v1.md VIS-08 *Following* (the pet follows its owner on the check-in map) and PRE-16 *On the map* (a lobby works as in any room). This is follow-up FU-1 of SIM-248 (work/tickets/SIM-248/plan.md, review.md).

## Scope
- Lobby door walk-in: the pet's path ends on its rest tile, which `petRestOf` / `petRestTile` give for a lobby member at spawn.
- Lobby door walk-out: the pet's path starts from that rest tile (`petFrom`).
- No import cycle between `walk.ts` and `pet-follow.ts`. Stamp the walk where both are known, e.g. `presenceMove`'s planned walks, or move the shared rest logic to a module both can import.

## Out of scope
- Seat walks and in-room lobby moves, which already work.
- Where a pet rests behind a south-facing owner. That UX question is open for Ming.
- Server, DB or API changes.

## Acceptance criteria
- [ ] A lobby walk-in from the door ends with the pet on its rest tile, with no jump after the walk ends.
- [ ] A lobby walk-out starts with the pet on its rest tile and follows the owner one tile behind to the door.
- [ ] A lobby without a door (fade in/out) and members without a pet behave as before.
- [ ] Seat walks are unchanged (golden snapshot unchanged).

## Technical notes
- `src/lib/sprites/walk.ts` (`planWalk` lobby branch around lines 268-285, `petNode`/`petBridge`, `stampPet`)
- `src/lib/sprites/pet-follow.ts` (`petRestOf`, `petRestTile`)
- `src/lib/sprites/move.ts` / `presenceMove`

## Test plan
- Unit (Vitest): the walk-in pet path ends on the rest tile; the walk-out pet starts from it; the no-door fade case; the no-pet case; seat walks unchanged.
- Manual: dev demo `/dev/roommap-lobby`. The PR shows a GIF of a walk-in and a walk-out with a pet (CLAUDE.md UI rule).

## Notes / answers from Ming
- 2026-12-17 — Ming: "Tạo ticket FU-1 và chạy luôn auto merged". Run now with no approval stop; consult and plan defaults are taken. Merge approved (batch 2026-12-17-13): the agent squash-merges after PASS and green CI, unless the real tier is high.

## Handoff
