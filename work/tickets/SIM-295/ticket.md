# SIM-295: The tug-of-war machine on the room map (GAM-21)

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-291, SIM-293, SIM-294.1 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | claude@2026-12-29T10:39:00Z |
| PR | — |

## Goal
Members find a free machine on the map, and colleagues see who is playing and who won.

## Scope reference
`docs/spec-v1.md`: GAM-21 *Play button*, *On the map*, performance. OQ-384, OQ-385. D256, D257.

## Scope
- Play on the nearest free machine, busy machines, the player and opponent on the machine, the win message.

## Out of scope
- Showing the rope live, spectators' actions, win boards.

## Acceptance criteria
- [ ] Play shows only on the near member's own screen, on the nearest free machine, also with several machines side by side.
- [ ] A busy machine shows who is playing and offers no Play button.
- [ ] Everyone in the room sees the opponent on the screen and, for a few seconds, a win; a loss is not announced.
- [ ] Changes arrive by the `tug` signal, and by the PRE-06 poll when the stream is down.
- [ ] The VIS-05 performance bar holds with 10 busy machines.

## Technical notes
- The arena and kiosk code in `src/lib/sprites/placement.ts`, `RoomMap.tsx` and `CheckinPage.tsx` handles one box per room; machines need a list.
- Edits the same map code as SIM-287: do not build both at once.
- From SIM-293 (D261): a win shows for 5 seconds, also when it pays nothing; a match that ends without a win is not shown as a loss (GAM-21). No signal is sent when a match time runs out, so use the end time in the answer.

## Test plan
- Unit: nearest free machine, several machines, signal handling. Manual: screenshots, performance check on the demo map.

## Notes / answers from Ming
Ming 2026-12-29 (D256): "ý tôi là game 1 người chơi với máy chứ k phải 2 đội chơi"; "làm luôn không thử, các mức thưởng sẽ
lần luọc là 50 100 200 300 500 cookie, 1 lượt chơi tốn 50 cookie. Có thể đặt nhiều máy trong sảnh". Same day (D257), all
defaults accepted and these tickets approved: "Duyệt & tạo 8 ticket".

## Handoff
