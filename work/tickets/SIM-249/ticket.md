# SIM-249: Draw the wave pose for lobby characters

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/644 |

## Goal
When a lobby member sends the wave emote, their character waves on the map as a seated character does, instead of showing the emote only in the follow tag.

## Scope reference
docs/spec-v1.md PRE-16 *On the map* ("emotes (PRE-11) … work as in any room"); PRE-11. Gap noted in SIM-229.3 impl-log (the seat-keyed `waves` map).

## Scope
- Key the wave pose by member so lobby (seatless) characters can play it.

## Out of scope
- New emotes or poses.

## Acceptance criteria
- [x] A lobby character plays the wave pose when its member sends the wave emote; reduced motion shows the emote without the animation, as for seats.
- [x] Seated characters wave exactly as before (golden snapshot unchanged).

## Technical notes
- Files: `src/lib/sprites/wave.ts` (or the `waves` map), `src/ui/roomlayout/WalkLayer.tsx`, `src/ui/roomlayout/RoomMap.tsx`

## Test plan
- Unit: Vitest for the new pure logic; seated golden snapshot unchanged.
- Manual: dev demo `/dev/roommap-lobby`; screenshots in the PR (CLAUDE.md UI rule).

## Notes / answers from Ming
- 2026-12-17 — Ming: "Create follow-up tickets" (lobby epic follow-ups).

## Handoff

### 2026-12-30 — claude — DONE
- Agent calls: 3, tokens as reported: planner×1 sonnet 179k, implementer×1 128k, reviewer×1 (not reported yet when written)
- Done: lobby characters wave; seated drawing unchanged; review PASS on attempt 1.
- In progress / next: Ming merges; wave art for outfits is a question for Ming.
- Gotchas: wave frames exist only for the base body and base shirt.
