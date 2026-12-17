# SIM-229.1: Lobby on the map: characters keyed by member, Online and find a colleague

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | ui, architecture |
| Gate | plan-approval |
| Depends on | SIM-228.2 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/526 |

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
Part A after the split (Ming, 2026-12-17); door spawn, walk-in/out, lobby controls and the end-to-end room-move AC moved to SIM-229.3.
- [ ] Seated rooms render exactly as before (placement golden snapshot unchanged).
- [ ] Remote motions, server positions, emotes, chat bubbles and own-entry are keyed by member id and follow the member across a seat change, a room move or a missing seat (lib level).
- [ ] The Online tab and find a colleague show "Lobby" for a seatless member; a find-a-colleague pick switches to the lobby and announces it.

## Technical notes
- Largest client change of the feature (architect consult). Copy in `src/ui/copy/`.

## Test plan
- Unit: Vitest for new pure logic (rules, spawn pick, validators).
- DB: `pnpm test:db` cases for every acceptance criterion that touches SQL.
- Manual: check-in view in dev with a lobby room and a seatless member.

## Notes / answers from Ming
- Plan approved (2026-12-17, batch 2026-12-17-8): Q1 split — this ticket is Part A, Part B → SIM-229.3; Q2 AC2 reworded (spawnTile parity, collision accepted) — moved to SIM-229.3; Q3 lobby look field — SIM-229.3; Q4 no pets in a lobby — follow-up; Q5 find a colleague lobby rows pickable (switch + announce).
- Merge approved (2026-12-17, batch 2026-12-17-8).

## Handoff
### 2026-12-17 — claude — DONE
- Agent calls: 5, tokens ≈503k subagent totals (frontend-developer×1 55k, software-architect×1 75k, planner×1 170k, implementer×1 119k, reviewer×1 83k; model per agent file)
- Done: Part A after the split — member-keyed motions/positions/emotes/bubbles/own entry; Online tab and find a colleague show "Lobby". Reviewer PASS attempt 1, all checks green (incl. build). PR #526.
- In progress / next: SIM-229.3 (Part B: door spawn, walk-in/out, lobby controls, lobby look field), then SIM-229.2.
- Gotchas: no screenshots possible (no dev page renders these components; check-in needs sign-in + DB) — PR says why; follow-up demo page. Review nits listed in review.md.
