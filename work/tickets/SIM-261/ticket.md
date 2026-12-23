# SIM-261: Pet battle rules library (GAM-10)

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | S |
| Areas | architecture |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | — |

## Goal
One pure, tested library decides every pet battle, so the result is the same whoever reads it and whenever.

## Scope reference
`docs/spec-v1.md` §6 GAM-10 *HP and moves*, *Rounds*, *No choice in time*, *End*, *No scheduler*. D236; OQ-343, OQ-345, OQ-349.

## Scope
- Pure code in `src/lib/pet-battle/`: move resolution, missed rounds, end rules in order, resolving overdue rounds from stored deadlines.

## Out of scope
- Database, API, locking and payouts (SIM-264); UI.

## Acceptance criteria
- [ ] All nine move pairs give the GAM-10 damage: Attack beats Special (1), Guard beats Attack (1), Special beats Guard (2), same move 0; HP starts at 3 and never goes below 0.
- [ ] A fighter who misses a round loses 1 HP if the opponent chose; if neither chose, nothing happens.
- [ ] The end rules apply in the GAM-10 order: 0 HP, both at two misses (void), one at two misses (void if they never chose, else forfeit), round 10 (higher HP, equal = draw).
- [ ] Several overdue rounds resolve in order from their stored deadlines, with the same result at any read time.
- [ ] Every match ends at most 105 s after it starts.

## Technical notes
- Files: `src/lib/pet-battle/*` (R1: lib imports only lib). The current time is a parameter, never read inside.

## Test plan
- Unit: all move pairs, 2 damage on 1 HP, each end rule and their order, round 10, overdue rounds.

## Notes / answers from Ming
Ming 2026-12-23 (D236): tactical rock-paper-scissors, arena on the map, both sides stake cookies, all pets equally
strong. Same day: OQ-343 to OQ-356 accepted with their defaults and the eight tickets approved ("Duyệt và tạo 8 ticket").

## Handoff
