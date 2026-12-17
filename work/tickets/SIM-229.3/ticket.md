# SIM-229.3: Lobby on the map: door spawn, walk-in/out, lobby controls

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | ui, architecture |
| Gate | plan-approval |
| Depends on | SIM-229.1 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/531 |

## Goal
Draw seatless lobby members on the room map: a lobby character appears at its spawn tile, walks in from the door and out from its current position, and the seat-only controls are hidden in a lobby (PRE-16). Split from SIM-229.1 (Ming, batch 2026-12-17-8); builds on SIM-229.1's member-keyed realtime layer.

## Scope reference
docs/spec-v1.md PRE-16 *On the map*, *Move room*; PRE-06 (line "in a lobby … focuses the character"), PRE-07, PRE-09, PRE-11; D216; OQ-284, OQ-285, OQ-289. Plan sketch: work/tickets/SIM-229.1/plan.md → *Split proposal*, Slice B, and Part B criteria B1–B5.

## Scope
- `Motion.seatId` nullable; home = seat spot or `spawnTile(grid, memberId)` (shared `src/lib/presence/spawn.ts`, new `src/lib/presence/home.ts`); the walk baseline diffs a member roster including seatless members.
- Walk-in from a door entry to the spawn tile (fade at the spawn tile with no door); walk-out from the current position; reduced motion shown standing.
- No position: drawn standing at the spawn tile; "Back to my seat" and the open tag hidden in a lobby; reset returns to the spawn tile; steering allowed in a lobby.
- An Online card or find-a-colleague pick in a lobby focuses the character.
- Lobby look: optional `character?` on `RoomPresenceMember` for seatless rows, resolved on the server like seat views (`src/server/presence/read.ts`); older answers fall back to the seed look (Ming, Q3 default).

## Out of scope
- Pets of lobby members (not drawn; follow-up, Ming Q4 default).
- Spreading members that hash to the same spawn tile (would change the shared server function; follow-up if wanted).
- Cards, switcher, editor and dashboard (SIM-229.2).

## Acceptance criteria
- [ ] Each lobby member with no position is drawn at `spawnTile(grid, memberId)`, the server's own function and grid; two ids that hash to different tiles are drawn on different tiles; sharing the door tile on a hash collision is accepted (Ming, Q2 default).
- [ ] Walk-in from the door, walk-out from the current position, reduced motion standing.
- [ ] "Back to my seat" and the open tag never show in a lobby; reset returns to the spawn tile.
- [ ] Emotes, bubbles and own-entry follow the member through a move between a seat room and a lobby on the map.
- [ ] An Online card or find-a-colleague pick in a lobby focuses the character.
- [ ] Seated rooms render exactly as before (placement golden snapshot unchanged).

## Technical notes
- Client spawn must use the same grid as the server (layout + catalog items incl. hidden ones + seat shapes); no spawn before the catalog items load.

## Test plan
- Unit: Vitest (spawn parity with the server grid, two members two tiles, lobby walk cases, null-seat `isAway`/`seatLook`/`ownHiddenSeat`, room-move case).
- Manual: dev check-in in a lobby with two seatless members; move seat room ↔ lobby.
- Screenshots / GIF in the PR (CLAUDE.md UI PR rule).

## Notes / answers from Ming
- 2026-12-17 — created from the SIM-229.1 split (batch 2026-12-17-8, Q1 default); Q2 (AC wording), Q3 (lobby look field), Q4 (no pets) per default.

- Plan approved (2026-12-17, batch 2026-12-17-9): Q1 one PR in 4 ordered commits; Q2 walk-in shows as a fade-in at the door tile (visible step through the door = follow-up if wanted).
- Merge approved (2026-12-17, batch 2026-12-17-9).

## Handoff
### 2026-12-17 — claude — DONE
- Agent calls: 10, tokens ≈760k subagent totals (frontend-developer×1 38k, software-architect×1 77k, planner×1 207k, implementer×2 226k + 24k (sonnet rework), reviewer×2 101k + 28k, security-ai-generated-code-auditor×2 32k + 26k; model per agent file unless noted)
- Done: lobby members drawn on the map (spawn tile parity with the server, fade-in at the door, walk-out, reduced motion standing), own steering and reset in a lobby, seat-only controls hidden, focus of a lobby character, server `character?` for seatless rows, dev page /dev/roommap-lobby with screenshots. Attempt 1 REWORK (no-literals copy test red on two demo labels), attempt 2 PASS. Security PASS ×2. PR #531.
- In progress / next: SIM-229.2 (entry points UI), SIM-230 (contract migration after the SIM-228 image is in production).
- Gotchas: run the FULL `pnpm test` after the last commit (the repo-wide copy test caught demo labels). Follow-ups in review.md (name tag clamp at the map edge, /dev/roommap 500, focus before catalog load, lobby wave pose).
