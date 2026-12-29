# SIM-287: Xì dách on the room map (GAM-16)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-281, SIM-282, SIM-284, SIM-286 |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-29 |
| Claimed by | |
| PR | — |

## Goal
Everyone in the room can see a round at the table, and a member nearby can open or join it.

## Scope reference
`docs/spec-v1.md` §6 GAM-16 *Open and join*, *On the map*, *Updates*; VIS-05. OQ-366. D254, D255.

## Scope
- Open and Join button at the table, banker and players, card backs, reveal, live updates.

## Out of scope
- Spectator bets, a list of past rounds.

## Acceptance criteria
- [x] A near member sees Open a round at a free table and Join while betting is open; the button can be reached by keyboard.
- [x] Every viewer sees the banker, the range while betting is open, the players and card backs, then all hands and who won.
- [x] Bets and the bank are never shown to other viewers.
- [x] The view follows the room signal, and its fallback while the stream is down.
- [x] Reduced motion and the VIS-05 performance bar hold with seven people at the table.

## Technical notes
- From SIM-281: seven five-card hands cover most of the table and leave no room for names, the range or results, so the map layout needs its own design (consult `ux-architect`); cards go on a separate canvas at device resolution; check the ranks with Windows and macOS fonts.
- Patterns: SIM-266 (arena on the map) and SIM-272 (joining from across the room; not in scope here).

## Test plan
- Unit: what is drawn per phase and viewer. Manual: screenshots, two browsers.

## Notes / answers from Ming
Ming 2026-12-28: "thêm idea làm game xì dách". 2026-12-29 (D254): "1. Làm 2. Cho cho người chọ user làm cái người mở đầu
ván game sẽ làm cái. Tối đa 7 người chơi cho 1 ván bao gồm cái 3. có. ngũ linh ăn gấp đôi 4. không tối đa cược. Rank cược
cho cái quy định". Same day (D255), all defaults accepted and these tickets approved: "Duyệt & tạo 10 ticket".

2026-12-29, Ming: "Duyệt hết, cho merge". Plan approved (2026-12-29, batch 2026-12-29-2), every default accepted. Merge approved (2026-12-29, batch 2026-12-29-2).

## Handoff
- 2026-12-29 09:15 — built and reviewed in batch 2026-12-29-2: REWORK twice, then PASS. The second-tab case is an acceptance criterion of SIM-288. After merge: check the card fonts on Windows and macOS. Next: SIM-288.
- 2026-12-29 09:25 — merged by the agent as [#619](https://github.com/mmlabs-online/simap/pull/619) (CI green, review PASS, Ming: "Duyệt hết, cho merge").
