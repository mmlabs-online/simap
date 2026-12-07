# Consult — frontend-developer — GAME-028 (2026-12-07)

Read only the spec, D152 and the ticket (no source files). Summary as returned:

D152 and PRE-09 agree with the GAME-028 ticket; no spec conflict.

## Recommendations
- Pure `src/lib/sprites/move.ts` state machine: stand / walk / sit; injected clock; intents goTile / goSpot / step / goSeat / skip; reduced-motion flag; `resetToSeat`; `startWalkOut` from the current position; result enum for no-path / taken.
- The own-seat sit emits no side effect (no presence write).
- Re-route keeps the in-flight step and re-paths from the tile being entered.
- Wire it in `useWalks.ts` or a new hook; route own presence-driven walks through the controller so there is a single writer.

## Risks
- Two writers on the own character.
- GAME-025/027 interfaces unknown.
- Server-driven resets (check-in end, 60 s stream expiry, layout invalidation) belong to GAME-030+.
- Esc skip is in PRE-07 but missing from the ticket scope.
- Hold-repeat at 357 ms per tile must not queue steps.

## Open questions
- Pathfinder API from GAME-025, including a path to the door.
- Who owns Esc and facing for arrow steps in GAME-027.
- Where the "can't reach" / "spot taken" cue is rendered.
- Whether others' presence walks reuse the same machine (recommended yes).
