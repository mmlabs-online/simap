# SIM-229.1: Lobby on the map: characters keyed by member, door spawn

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P1 |
| Size | M |
| Areas | ui, architecture |
| Gate | plan-approval |
| Depends on | SIM-228.2 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | claude@2026-12-17T10:52Z |
| PR | — |

## Goal
Draw seatless lobby members on the room map: the sprite and realtime layer tracks characters by member instead of seat, and a lobby member walks in from the door and moves freely.

## Scope reference
docs/spec-v1.md PRE-16 *On the map*; PRE-06, PRE-07, PRE-09, PRE-11; D216; OQ-289.

## Scope
- Key motions, emotes, chat bubbles and own-entry by `memberId` (`src/lib/sprites/{remote,move,idle,placement,walk}.ts`, `src/lib/realtime/{own-entry,emotes}.ts`, `src/lib/chat/bubbles.ts`, `src/ui/roomlayout/**`).
- Lobby walk-in to the spawn tile (same rule as the server), walk-out from the current position, reduced motion shown standing.
- No position: draw at the spawn tile; "Back to my seat" and the open tag hidden in a lobby; reset means back to the spawn tile.
- Online tab shows "Lobby" instead of a seat code; find a colleague names the lobby.

## Out of scope
- Cards, switcher, editor and dashboard (SIM-229.2).

## Acceptance criteria
- [ ] Seated rooms render exactly as before (placement golden snapshot unchanged or updated with a reviewed reason).
- [ ] Two lobby members with no position are drawn on different spawn tiles, matching the server's pick.
- [ ] Emotes, bubbles and own-entry follow the member through a move between rooms.
- [ ] The Online tab and find a colleague show "Lobby" for a seatless member.

## Technical notes
- Largest client change of the feature (architect consult). Copy in `src/ui/copy/`.

## Test plan
- Unit: Vitest for new pure logic (rules, spawn pick, validators).
- DB: `pnpm test:db` cases for every acceptance criterion that touches SQL.
- Manual: check-in view in dev with a lobby room and a seatless member.

## Notes / answers from Ming
—

## Handoff
