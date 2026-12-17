# SIM-248: Pets follow lobby members on the map

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, architecture |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-17 |
| Claimed by | claude@2026-12-17T16:46Z |
| PR | https://github.com/mmlabs-online/simap/pull/543 |

## Goal
A lobby member's pet is drawn and follows them on the map, as a seated member's pet does, so the lobby looks like any room.

## Scope reference
docs/spec-v1.md PRE-16 *On the map* (a lobby works "as in any room"); pets (GAME pet tickets, D-entries on pets). Deferred in SIM-229.1/SIM-229.3 (Ming, Q4 default "not drawn; follow-up").

## Scope
- Pet look for seatless lobby rows (optional `pet?` on `RoomPresenceMember`, resolved like seat views with `petOfStored`) — server, read-only, org-scoped.
- A rest tile for a lobby member's pet near the spawn tile / character (off-seat allocator).
- Pet follow for lobby characters keyed by member.

## Out of scope
- New pet art or behaviours.
- Seat-room pet behaviour (unchanged).

## Acceptance criteria
- [ ] A lobby member with a pet has it drawn next to them and it follows their walk.
- [ ] A lobby member without a pet draws as today.
- [ ] Seated rooms render exactly as before (golden snapshot unchanged).
- [ ] The pet field is org-scoped (R6) and optional (older answers still work).

## Technical notes
- Files: `src/server/presence/read.ts`, `src/lib/presence/types.ts`, `src/lib/presence/home.ts`, `src/lib/sprites/pet-*`, `src/ui/roomlayout/**`

## Test plan
- Unit: Vitest for the new pure logic; seated golden snapshot unchanged.
- Manual: dev demo `/dev/roommap-lobby`; screenshots in the PR (CLAUDE.md UI rule).

## Notes / answers from Ming
- 2026-12-17 — Ming: "Create follow-up tickets" (lobby epic follow-ups).

- Merge approved (2026-12-17, batch 2026-12-17-12): "chạy SIM-248 ngay bây giờ auto merged" — no approval stop; plan defaults taken.

## Handoff
